// #52 update, part C - real-browser check of the three delivery methods in checkout: Personalise (share / now / schedule),
// the review on Payment (delivery row + one "Gift card EUR 1.99" line and no service fee - client decision 22 Oct 2026), and the paid "Share yourself"
// confirmation with the copy-link card. Uses a real Gift on the dev database, never pays through Mollie in the browser: the
// paid confirmation is checked on a payment the backend smoke test completed through the webhook handler.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync(new URL('../../BACKEND/.env', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const { data: gift } = await sb.from('gifts').select('id').eq('status', 'published').eq('title_en', "Chef's Tasting Menu for Two").limit(1).single();
const { data: shared } = await sb.from('gift_instances').select('payment_id').eq('delivery_mode', 'share').order('created_at', { ascending: false }).limit(1).single();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('lg-intro-seen', '1'); if (!localStorage.getItem('lg_locale')) localStorage.setItem('lg_locale', 'en'); } catch {} });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
try {
  await page.goto(`http://localhost:3000/checkout/${gift.id}/personalise/now`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#recipientName', { timeout: 60000 });
  check('three delivery options are offered', (await page.locator('[data-testid^="delivery-"]').count()) === 3);
  // Wrapped needs BOTH the frontend flag (NEXT_PUBLIC_LG_WRAPPED) and the backend flag; with it off there is no card choice at all.
  const frontendFlag = /^NEXT_PUBLIC_LG_WRAPPED=true\s*$/m.test(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
  const wrappedOn = frontendFlag && (await (await fetch('http://localhost:3001/api/lg/wrapped/vibes')).json()).enabled === true;
  check('the Classic/Wrapped choice is shown only while Wrapped is switched on (frontend + backend flag)', (await page.locator('[data-testid="card-style-choice"]').count()) === (wrappedOn ? 1 : 0));
  check('send-now shows the recipient email fields', (await page.locator('#recipientEmail').count()) === 1 && (await page.locator('#recipientEmailConfirm').count()) === 1);

  await page.click('[data-testid="delivery-share"]');
  check('share hides the recipient email fields', (await page.locator('#recipientEmail').count()) === 0 && (await page.locator('#recipientEmailConfirm').count()) === 0);
  // 30 Nov 2026: the Link tile itself explains the link (the separate info block below the tiles is gone)
  check('share explains the link', /WhatsApp/.test(await page.locator('[data-testid="delivery-share"]').innerText()));
  check('share has no "details confirmed" checkbox to tick', (await page.locator('#detailsConfirmed').count()) === 0);

  await page.click('[data-testid="delivery-later"]');
  check('schedule shows date and time pickers + email fields', (await page.locator('#scheduledDate').count()) === 1 && (await page.locator('#recipientEmail').count()) === 1);

  await page.click('[data-testid="delivery-share"]');
  await page.fill('#recipientName', 'Lisa');
  // occasion chip
  await page.getByRole('button', { name: /^Birthday/ }).first().click();
  await page.getByRole('button', { name: /Continue to payment/ }).first().click();
  await page.waitForURL(/\/payment/, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const txt = await page.locator('body').innerText();
  check('payment review shows the share delivery row', /share the gift link yourself/i.test(txt), txt.slice(0, 300));
  check('payment review shows no recipient email line for share', !/@/.test(await page.locator('[data-testid="review-delivery-share"]').evaluate((e) => e.closest('section')?.innerText ?? '')));
  const fee = await page.locator('[data-testid="card-fee-label"]').first().innerText();
  check('the fee line is the Gift Card (EUR 1.99), not a service fee', /Gift card/.test(fee) && !/service fee/i.test(txt), fee);
  check('exactly one fee line, no "Classic Giftcard" wording', (await page.locator('[data-testid="card-fee-label"]:visible').count()) === 1 && !/Classic Giftcard/i.test(txt), '');
  check('total = gift price + 1.99 (115.00 + 1.99)', /116[.,]99/.test(txt), txt.slice(-300));

  // paid confirmation of a share purchase
  await page.goto(`http://localhost:3000/checkout/thank-you?payment_id=${shared.payment_id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="gift-share-link"]', { timeout: 60000 });
  check('confirmation heading: "Your gift is ready"', /your gift is ready/i.test(await page.locator('h1').innerText()), await page.locator('h1').innerText());
  check('confirmation text: "Share the link whenever you like"', /share the link whenever you like/i.test(await page.locator('body').innerText()));
  check('the status is a real delivery status (Ready to share, or Gift opened once the recipient opened that gift), never "Sent"', /Ready to share|Gift opened/.test(await page.locator('body').innerText()) && !/Sent/.test(await page.locator('[data-testid="gift-share-link"]').innerText()));
  const url = await page.locator('[data-testid="gift-share-url"]').innerText();
  check('confirmation shows the unique gift link', /\/gifts\/reveal\/[0-9a-f]{20,}/.test(url), url);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('[data-testid="gift-share-copy"]');
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('Copy link puts the link on the clipboard', clip === url, clip);
  check('copy button confirms "Copied"', /Copied/.test(await page.locator('[data-testid="gift-share-copy"]').innerText()));
  const emailHref = await page.locator('[data-testid="gift-share-email"]').getAttribute('href');
  check('Email shortcut opens a mail with the link', emailHref.startsWith('mailto:?subject=') && emailHref.includes(encodeURIComponent(url)), emailHref);
  check('WhatsApp and SMS shortcuts carry the link', (await page.locator('[data-testid="gift-share-whatsapp"]').getAttribute('href')).includes(encodeURIComponent(url)) && (await page.locator('[data-testid="gift-share-sms"]').getAttribute('href')).includes(encodeURIComponent(url)));
  check('no email details shown for a shared gift', !/Verzonden naar|Sent to/i.test(await page.locator('body').innerText()));
  check('no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
} catch (e) {
  fail++;
  console.log('  ERROR', e.message.slice(0, 500));
  try { console.log('  URL', page.url()); await page.screenshot({ path: 'ds-debug.png' }); } catch { /* gone */ }
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
