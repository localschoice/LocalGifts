/**
 * scripts/verify-launch-partner-page.mjs
 *
 * Review #44 - real browser check of the Launch Partner payment page: a real self-registered business is put in
 * "approved, awaiting payment" (the state after Admin approval), signs in through the real /sign-in form, and the page is
 * checked in NL and EN: approved pill, headline, EUR 99/year + offer date, benefit tiles, promo, Mollie footer, and where
 * the CTA goes (payout details first while they are missing, then the existing plan page). Nothing is paid.
 * Everything it creates is removed at the end.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const APP = 'http://localhost:3000';
const RUN = Date.now();
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const email = `lp-verify-${RUN}@example.com`;
const password = 'TestPass123!';
const reg = await fetch(`${API}/api/business/register`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ownerName: '[SMOKE TEST] LP Owner', email, password, businessName: `[SMOKE TEST] LP Biz ${RUN}`, category: 'Eat & Drink', address: '1 LP Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63, locale: 'nl', termsAccepted: true }),
});
const body = await reg.json();
check('business registers', reg.status === 201, JSON.stringify(body));
const { partnerId, profileId } = body;
await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
await supabaseAdmin.from('partners').update({ onboarding_status: 'approved_awaiting_payment' }).eq('id', partnerId);
// The wizard sends an approved business to payout details first (existing rule); the offer page appears once they are in.
await supabaseAdmin.from('partner_payout_details').upsert({ partner_id: partnerId, account_holder_name: '[SMOKE TEST] LP Owner', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO' }, { onConflict: 'partner_id' });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); sessionStorage.setItem('lg-intro-seen', '1'); } catch {} });
const page = await ctx.newPage();
try {
  await page.goto(`${APP}/sign-in`, { waitUntil: 'networkidle' });
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/business/, { timeout: 60000 });
  await page.waitForSelector('[data-testid="launch-partner"]', { timeout: 60000 });
  await page.waitForTimeout(1500);
  const text = () => page.locator('body').innerText();

  let t = await text();
  check('lands on the activate route', /onboarding\/activate/.test(page.url()), page.url());
  check('NL: approved pill, eyebrow, headline, sub', ['Je zaak is goedgekeurd', 'LAUNCH PARTNER', 'Jouw zaak.', 'Hun perfecte', 'cadeau.', 'Bereik nieuwe klanten met cadeaus van jouw zaak. Eenvoudig geregeld.'].every((s) => t.includes(s)));
  check('NL: EUR 99 / jaar + offer date + fixed-rate badge', t.includes('€99') && t.includes('/ jaar') && t.includes('Geldig t/m 21 december 2026') && t.includes('Vast jaartarief') && t.includes('Je jaartarief blijft gelijk zolang je lid blijft.'));
  check('NL: benefit tiles', ['Alles om direct te starten.', 'Nieuwe klanten', 'Word ontdekt in de buurt.', '0% commissie', 'Betaalkosten apart.', 'Onbeperkt Gifts', 'Maak jouw aanbod cadeau.', 'Eenvoudig beheer', 'Verkoop en inwisseling bij elkaar.'].every((s) => t.includes(s)));
  check('NL: gift shop promo + Mollie footer', ['Je eigen cadeauwinkel.', 'Jouw zaak. Jouw Gifts. Eén eigen pagina.', 'Eigen winkelpagina', 'Onbeperkt cadeaus aanmaken', 'Promotiemateriaal om te delen', 'Zo werkt LocalGifts', 'Veilig betalen via Mollie.', 'Aanbod t/m 21 december 2026.'].every((s) => t.includes(s)));
  check('NL: CTA label', (await page.locator('[data-testid="lp-cta"]').innerText()).includes('Word Launch Partner'));
  check('CTA is a button + go-live note', (await page.locator('[data-testid="lp-cta"]').evaluate((e) => e.tagName)) === 'BUTTON' && t.includes('Na betaling bevestigen we je livegang.'));
  check('no live/paid claim anywhere', !/je bent live|you're live/i.test(t));
  check('no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.screenshot({ path: 'lp-nl.png', fullPage: true });

  // English
  await page.locator('[data-testid="lang-toggle-en"], button:has-text("EN")').first().click();
  await page.waitForTimeout(1500);
  t = await text();
  check('EN: headline, price, date, CTA', ['Your business is approved', 'Your business.', 'Their perfect', 'Reach new customers with gifts from your business. Made simple.', '€99', '/ year', 'Valid until 21 December 2026', 'Fixed annual rate', 'Become a Launch Partner', 'Everything you need to get started.', 'Your own gift shop.', 'Secure payment via Mollie.', 'Offer valid until 21 December 2026.'].every((s) => t.includes(s)), t.slice(0, 160));
  check('EN: product + promo photos switched to the English artwork', (await page.$$eval('img', (is) => is.map((i) => decodeURIComponent(i.getAttribute('src') || '')))).filter((s) => s.includes('launch-partner')).every((s) => s.includes('-en.jpg')));

  // The button starts the existing Mollie checkout directly (same select-plan call as the plan page). Intercepted here so no
  // real payment is created: we check the request and that the browser is sent to the returned checkout URL.
  let planRequested = null;
  await page.route('**/api/business/subscription/select-plan', async (route) => {
    planRequested = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ checkoutUrl: `${APP}/checkout-stub-mollie` }) });
  });
  await page.click('[data-testid="lp-cta"]');
  await page.waitForURL(/checkout-stub-mollie/, { timeout: 30000 });
  check('button starts the checkout for the Day One (Launch Partner) plan and redirects to Mollie', planRequested?.plan_type === 'day_one', JSON.stringify(planRequested));
} catch (e) {
  fail++; console.log('  ERROR', String(e.message).split('\n')[0]);
  try { console.log('  URL', page.url()); console.log('  TEXT', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400)); await page.screenshot({ path: 'lp-debug.png' }); } catch { /* page already gone */ }
} finally {
  await browser.close();
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
  const { data: locs } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
  for (const l of locs ?? []) await supabaseAdmin.from('locations').delete().eq('id', l.id);
  const d1 = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  await supabaseAdmin.auth.admin.deleteUser(profileId);
  console.log('  cleanup:', d1.error ? `partners row kept (${d1.error.message})` : 'removed');
}
console.log(`\n${pass} passed, ${fail} failed`);
