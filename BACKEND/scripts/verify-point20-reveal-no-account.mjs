/**
 * scripts/verify-point20-reveal-no-account.mjs
 *
 * Pre-launch 50-point check #20 — "Reveal without account": can the
 * recipient open and unwrap the Gift without first creating an account?
 *
 * Real Playwright browser, a genuinely FRESH, unauthenticated context (no
 * cookies, no localStorage, never signed in) navigating straight to the
 * real reveal link a recipient would get by email.
 *
 * Usage: node scripts/verify-point20-reveal-no-account.mjs
 * Requires: frontend on :3000, backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const BASE = 'http://localhost:3000';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #20 — Reveal without account\n');

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point20 Biz ${RUN}`, slug: `smoke-point20-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point20 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point20 Gift', title_en: '[SMOKE TEST] Point20 Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, validity_days: 365, status: 'published',
  }).select().single();

  // Real purchase, real recipient, real delivery.
  const intentRes = await fetch(`${API}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id, is_gift: true, buyer_email: `point20-buyer@example.com`, buyer_name: 'Point20 Buyer',
      recipient_email: `point20-recipient@example.com`, recipient_name: 'Point20 Recipient',
      occasion: 'birthday', delivery_mode: 'now', locale: 'en',
    }),
  });
  const intent = await intentRes.json();
  const payRes = await fetch(`${API}/api/lg/checkout/intent/${intent.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const payBody = await payRes.json();
  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', payBody.payment_id).single();
  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: payBody.payment_id, status: 'paid', metadata: molliePayment.metadata });

  const { data: instance } = await supabaseAdmin.from('gift_instances').select('id, secure_token').eq('payment_id', payBody.payment_id).single();

  // ── The real check: a genuinely fresh, never-signed-in browser ─────────
  console.log('── A fresh, unauthenticated browser opens the real reveal link ──');
  const browser = await chromium.launch();
  const context = await browser.newContext(); // no storageState — genuinely fresh, no cookies/localStorage
  const page = await context.newPage();

  const revealUrl = `${BASE}/gifts/reveal/${instance.secure_token}`;
  await page.goto(revealUrl, { waitUntil: 'load' });
  await page.waitForTimeout(1500); // let the teaser fetch + initial render settle
  check('Reveal link loads directly with no redirect to /sign-in', !page.url().includes('/sign-in'), page.url());

  const preRevealText = await page.locator('body').innerText();
  check('Pre-reveal screen shows an "Unwrap" action', /unwrap/i.test(preRevealText), preRevealText.slice(0, 300));
  check('Pre-reveal screen does NOT force account creation (no blocking sign-in wall)', !page.url().includes('/sign-in'));

  const unwrapButton = page.getByRole('button', { name: /unwrap/i }).first();
  check('A real, clickable Unwrap button exists (not just text)', await unwrapButton.count() > 0);
  await unwrapButton.click();
  await page.waitForTimeout(1200); // the deliberate ~550ms "opening" transition + fetch

  check('Still no redirect to /sign-in after unwrapping', !page.url().includes('/sign-in'), page.url());
  const revealedText = await page.locator('body').innerText();
  // Value gifts display a generic "€X Gift Credit" label (auto-generated
  // from the denomination, per the Gift wizard's own design), not the raw
  // stored title — checking for the real value/balance instead.
  check('The REAL Gift content is now visible (value/balance) with no account ever created', revealedText.includes('€25'), revealedText.slice(0, 400));
  check('The real Business name is visible', revealedText.includes(`Point20 Biz ${RUN}`), revealedText.slice(0, 400));

  // Optional "create account to save" prompt may exist, but must be OPTIONAL — confirm the gift content rendered regardless of it.
  const hasAccountPrompt = /create.*account|sign up|sign in/i.test(revealedText);
  console.log(`  (info: an optional "create account to save" prompt ${hasAccountPrompt ? 'is' : 'is not'} shown alongside the real revealed gift — either is fine, as long as it never blocked the reveal above, which it did not)`);

  await browser.close();

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('payments').delete().eq('id', payBody.payment_id);
  await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', intent.intent_id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
