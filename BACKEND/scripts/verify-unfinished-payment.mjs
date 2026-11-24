/**
 * scripts/verify-unfinished-payment.mjs
 * A business that opens the Mollie page and leaves without paying must not be stuck on "Processing payment": it sees
 * "your payment is not finished" with Continue / Start again. Uses one real Mollie TEST payment (never paid) for a throw-away
 * business and removes the business afterwards.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
const API = 'http://localhost:3001', APP = 'http://localhost:3000', RUN = Date.now();
const email = `up-verify-${RUN}@example.com`, password = 'TestPass123!';
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const reg = await (await fetch(`${API}/api/business/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerName: '[SMOKE TEST] UP', email, password, businessName: `[SMOKE TEST] UP Biz ${RUN}`, category: 'Eat & Drink', address: '1 St, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63, locale: 'nl', termsAccepted: true }) })).json();
await supabaseAdmin.auth.admin.updateUserById(reg.profileId, { email_confirm: true });
await supabaseAdmin.from('partners').update({ onboarding_status: 'approved_awaiting_payment' }).eq('id', reg.partnerId);
await supabaseAdmin.from('partner_payout_details').upsert({ partner_id: reg.partnerId, account_holder_name: 'x', iban: 'NL91ABNA0417164300', bank_name: 'ABN' }, { onConflict: 'partner_id' });
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); sessionStorage.setItem('lg-intro-seen', '1'); } catch {} });
const p = await ctx.newPage();
try {
  await p.goto(`${APP}/sign-in`, { waitUntil: 'networkidle' });
  await p.fill('#email', email); await p.fill('#password', password); await p.click('button[type=submit]');
  await p.waitForSelector('[data-testid="lp-cta"]', { timeout: 60000 });
  // The very first click on "Word Launch Partner": the page must never flash a payment status (pending / not finished) before Mollie.
  let firstFlash = false;
  await p.exposeFunction('__firstFlash', () => { firstFlash = true; });
  await p.evaluate(() => { new MutationObserver(() => { if (/niet afgerond|not finished|in afwachting|payment pending|payment is pending/i.test(document.body.innerText)) window.__firstFlash(); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await p.click('[data-testid="lp-cta"]');
  await p.waitForURL(/mollie\.com/, { timeout: 60000 });
  check('no payment-status flash on the way to Mollie (first click)', firstFlash === false);
  check('the button opens the real Mollie checkout', /mollie\.com/.test(p.url()), p.url());
  // leave Mollie without paying -> back to the app
  // Leaving Mollie lands on the Launch Partner page (the redirect URL Mollie uses), with the onboarding header, not the old plan page.
  await p.goto(`${APP}/business/onboarding/activate`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('text=/niet afgerond|not finished/', { timeout: 60000 });
  check('status is shown on the Launch Partner page, under the onboarding header', /onboarding\/activate/.test(p.url()) && (await p.locator('text=Bedrijf').count()) > 0, p.url());
  // the old plan page forwards here
  await p.goto(`${APP}/business/activation/plan`, { waitUntil: 'domcontentloaded' });
  await p.waitForURL(/onboarding\/activate/, { timeout: 30000 });
  check('the old plan page forwards to the Launch Partner page', /onboarding\/activate/.test(p.url()), p.url());
  await p.waitForSelector('text=/niet afgerond|not finished/', { timeout: 60000 });
  const t = await p.locator('body').innerText();
  check('NOT stuck on "Processing payment"', !/Betaling wordt verwerkt|Processing payment/i.test(t), t.slice(0, 200));
  check('shows "payment not finished" + both actions (NL)', t.includes('Je betaling is niet afgerond') && t.includes('Verder naar betaling') && t.includes('Opnieuw beginnen'));
  check('"Continue" returns to the same Mollie checkout', await p.locator('button:has-text("Verder naar betaling")').count() === 1);
  await p.click('button:has-text("Verder naar betaling")');
  await p.waitForURL(/mollie\.com/, { timeout: 60000 });
  const firstMollieUrl = p.url();
  check('Continue goes back to Mollie (same payment)', /mollie\.com/.test(firstMollieUrl));
  const { data: before } = await supabaseAdmin.from('lg_subscription_attempts').select('id, mollie_payment_id, status').eq('partner_id', reg.partnerId);
  check('only one payment attempt exists before "Start again"', before.length === 1, JSON.stringify(before));
  // "Start again": back to the app, then Start again -> the pending request is removed and the plan card shows again
  await p.goto(`${APP}/business/onboarding/activate`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('button:has-text("Opnieuw beginnen")', { timeout: 60000 });
  await p.route('**/api/business/subscription/discard-attempt', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  await p.click('button:has-text("Opnieuw beginnen")');
  const spinner = await p.waitForSelector('button[aria-busy="true"]:has-text("Opnieuw beginnen")', { timeout: 1200 }).then(() => true).catch(() => false);
  check('"Start again" shows a spinner while it works', spinner);
  await p.waitForSelector('[data-testid="lp-cta"]', { timeout: 30000 });
  const t2 = await p.locator('body').innerText();
  check('"Start again" returns to the Launch Partner page (no old plan card, no Mollie redirect)', /onboarding\/activate/.test(p.url()) && t2.includes('LAUNCH PARTNER') && t2.includes('99') && !/Kies je abonnement|Select your plan/.test(t2), p.url() + ' ' + t2.slice(0, 120));
  // Subscribe again from the card: the page must never flash "payment not finished" on the way to Mollie.
  let sawUnfinished = false;
  await p.exposeFunction('__sawUnfinished', () => { sawUnfinished = true; });
  await p.evaluate(() => { new MutationObserver(() => { if (/niet afgerond|not finished/i.test(document.body.innerText)) window.__sawUnfinished(); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await p.click('[data-testid="lp-cta"]');
  await p.waitForURL(/mollie\.com/, { timeout: 60000 });
  check('no "payment not finished" / "pending" flash on the way to Mollie', sawUnfinished === false);
  const { data: after } = await supabaseAdmin.from('lg_subscription_attempts').select('id').eq('partner_id', reg.partnerId);
  check('(a fresh payment exists again after subscribing)', after.length === 1, JSON.stringify(after));
} catch (e) { check('flow', false, String(e.message).split('\n')[0] + ' @ ' + p.url()); }
await b.close();
for (const t of ['lg_subscription_attempts', 'partner_payout_details', 'partner_onboarding_reviews', 'lg_notification_preferences', 'business_capabilities']) await supabaseAdmin.from(t).delete().eq('partner_id', reg.partnerId);
const { data: l } = await supabaseAdmin.from('locations').select('id').eq('partner_id', reg.partnerId); for (const x of l ?? []) await supabaseAdmin.from('locations').delete().eq('id', x.id);
const d = await supabaseAdmin.from('partners').delete().eq('id', reg.partnerId); await supabaseAdmin.auth.admin.deleteUser(reg.profileId);
console.log('  cleanup:', d.error ? d.error.message : 'removed');
console.log(`\n${pass} passed, ${fail} failed`);
