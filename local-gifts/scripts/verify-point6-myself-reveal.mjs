/**
 * scripts/verify-point6-myself-reveal.mjs
 *
 * SUPERSEDED (Gift Reveal V16, 17 Nov 2026, D07): a purchase for yourself now opens the same V16 Reveal with automatic self-gift
 * wording; the old "For Myself" opening page checked below is no longer reached. See scripts/verify-reveal-v16.mjs (section E).
 *
 * Client doc "LG - Review" point 6 ("Add a 'For Myself' Opening Page
 * Variant") — real, end-to-end Playwright verification against the actual
 * running apps (local-gifts :3000, backend :3001).
 *
 * Covers:
 * A. A real self-purchase (`is_gift: false`) gift instance's reveal page
 *    shows the new "For Myself" variant — the exact client-supplied copy,
 *    the "Open my LocalGift" CTA, no sender/recipient wording, no personal
 *    message tag.
 * B. The EXISTING gifted variant (`is_gift: true`) is UNCHANGED — same
 *    sender/recipient copy, same "Unwrap your gift" CTA — per the client's
 *    own explicit "the received-gift version already exists and should
 *    remain unchanged."
 * C. Clicking through the "for myself" variant's CTA reuses the SAME real
 *    opening functionality (the full reveal, QR/redemption code) — no
 *    separate flow, per the brief.
 * D. Dutch locale renders the Dutch "for myself" copy.
 *
 * Usage: node scripts/verify-point6-myself-reveal.mjs
 * Requires: backend :3001, local-gifts :3000 both running.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import crypto from 'crypto';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const BASE = 'http://localhost:3000';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}
async function waitForText(page, text, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await page.locator('body').innerText()).includes(text)) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

async function createPaidInstance({ isGift, locale, recipientName, personalMessage }) {
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point6 Reveal ${RUN}-${Math.random().toString(36).slice(2, 7)}`,
    slug: `smoke-point6-reveal-${RUN}-${Math.random().toString(36).slice(2, 7)}`,
    category: 'Eat & Drink', description_nl: 't', description_en: 't', address: '1 Reveal St',
    active: true, scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value',
    title_nl: '[SMOKE TEST] Cadeaubon', title_en: '[SMOKE TEST] Gift Voucher',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();

  const { data: payment } = await supabaseAdmin.from('payments').insert({
    mollie_payment_id: `pi_point6_${RUN}_${Math.random().toString(36).slice(2, 8)}`, product: 'lg_gift',
    customer_email: `point6-${RUN}@example.com`, customer_name: 'Point6 Tester',
    pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(),
    amount_cents: 2500, original_amount: 25, discount_amount: 0,
    status: 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString(),
    locale,
  }).select().single();

  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `point6-${RUN}@example.com`, buyer_name: '[SMOKE TEST] Point6 Buyer',
    is_gift: isGift,
    recipient_name: recipientName, recipient_email: recipientName ? `point6-recipient-${RUN}@example.com` : null,
    personal_message: personalMessage,
    value_cents: 2500, balance_cents: 2500, price_paid_cents: 2500,
    status: 'delivered', payment_id: payment.id, delivered_at: new Date().toISOString(),
  }).select().single();

  return { location, gift, payment, instance };
}

async function main() {
  console.log('\n🧪 Point 6 — "For Myself" Opening Page Variant\n');

  console.log('── Part A: real self-purchase renders the new "For Myself" variant (EN) ──');
  const myself = await createPaidInstance({ isGift: false, locale: 'en', recipientName: null, personalMessage: null });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${BASE}/gifts/reveal/${myself.instance.secure_token}`, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const artSrc = await page.locator('img[src*="self-revel"]').first().getAttribute('src').catch(() => null);
  check('Renders the real self-revel.png champagne-envelope artwork (headline/subheadline are baked into it)', !!artSrc, `got "${artSrc}"`);
  const bodyMyself = await page.locator('body').innerText();
  check('Shows the "Open my LocalGift" CTA', bodyMyself.includes('Open my LocalGift'));
  check('Shows "No account needed"', bodyMyself.includes('No account needed'));
  check('Does NOT show sender/recipient wording ("sent you")', !bodyMyself.includes('sent you'));
  check('Does NOT show the personal-message framing ("A message from")', !bodyMyself.includes('A message from'));
  check('Does NOT show "You received a Gift"', !bodyMyself.includes('You received a Gift'));

  console.log('\n── Part B: the EXISTING gifted variant is unchanged ──');
  const gifted = await createPaidInstance({ isGift: true, locale: 'en', recipientName: '[SMOKE TEST] Point6 Recipient', personalMessage: 'Enjoy this on me!' });
  const giftedPage = await browser.newPage();
  await giftedPage.goto(`${BASE}/gifts/reveal/${gifted.instance.secure_token}`, { timeout: 60000 });
  await waitForText(giftedPage, 'Point6 Buyer');
  const bodyGifted = await giftedPage.locator('body').innerText();
  check('Still shows the sender name', bodyGifted.includes('Point6 Buyer'));
  check('Still shows the personal message', bodyGifted.includes('Enjoy this on me!'));
  check('Still shows "Unwrap your gift" (not the myself CTA)', bodyGifted.includes('Unwrap your gift'));
  check('Does NOT show the myself-only headline', !bodyGifted.includes('Something special, just for you.'));

  console.log('\n── Part C: clicking through reuses the real opening functionality ──');
  await page.getByRole('button', { name: /Open my LocalGift/i }).first().click();
  await page.waitForURL((url) => url.pathname.endsWith('/gift'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const bodyAfterOpen = await page.locator('body').innerText();
  check('Real full reveal loads after clicking (shows real gift value + redeem UI)', bodyAfterOpen.includes('€25') && bodyAfterOpen.includes('Use your voucher'));
  check('Shows a real redemption QR/code area (same as the gifted flow)', bodyAfterOpen.includes('Show this QR code at the register'));

  console.log('\n── Part D: Dutch locale renders the Dutch "for myself" copy ──');
  const myselfNl = await createPaidInstance({ isGift: false, locale: 'nl', recipientName: null, personalMessage: null });
  const nlPage = await browser.newPage();
  await nlPage.goto(`${BASE}/gifts/reveal/${myselfNl.instance.secure_token}`, { timeout: 60000 });
  const sawNl = await waitForText(nlPage, 'Iets speciaals, alleen voor jou.');
  check('Shows the Dutch headline', sawNl);
  const bodyNl = await nlPage.locator('body').innerText();
  check('Shows the Dutch CTA "Open mijn LocalGift"', bodyNl.includes('Open mijn LocalGift'));

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  console.log('Cleaning up test data…');
  for (const fixture of [myself, gifted, myselfNl]) {
    await supabaseAdmin.from('gift_instances').delete().eq('id', fixture.instance.id);
    await supabaseAdmin.from('payments').delete().eq('id', fixture.payment.id);
    await supabaseAdmin.from('gifts').delete().eq('id', fixture.gift.id);
    await supabaseAdmin.from('locations').delete().eq('id', fixture.location.id);
  }
  console.log('✅ Cleanup complete.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
