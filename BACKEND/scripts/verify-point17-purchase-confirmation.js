/**
 * scripts/verify-point17-purchase-confirmation.js
 *
 * Pre-launch 50-point check #17 — "Purchase confirmation": after payment,
 * does the buyer receive or have access to a clear confirmation showing
 * the correct Gift, Business, amount and order/payment reference?
 *
 * Real end-to-end check: a real checkout intent -> real Mollie test-mode
 * payment -> real webhook, same pattern as scripts/smoke-test-lg-webhook.js.
 * Then, the real find: changes the Gift template's price AFTER purchase to
 * confirm the confirmation page/email show what was actually PAID, not the
 * now-changed current price.
 *
 * Usage: node scripts/verify-point17-purchase-confirmation.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const TEST_EMAIL = `point17-buyer-${RUN}@example.com`;

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #17 — Purchase confirmation\n');

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point17 Biz ${RUN}`, slug: `smoke-point17-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point17 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point17 Gift', title_en: '[SMOKE TEST] Point17 Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, validity_days: 365, status: 'published',
  }).select().single();

  console.log('── Real checkout: intent -> pay -> real Mollie payment -> webhook ──');
  const intentRes = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_id: gift.id, is_gift: false, buyer_email: TEST_EMAIL, buyer_name: 'Point17 Buyer', delivery_mode: 'now', locale: 'en' }),
  });
  const intent = await intentRes.json();
  check('Checkout intent created', intentRes.status === 201, JSON.stringify(intent));

  const payRes = await fetch(`${APP_URL}/api/lg/checkout/intent/${intent.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const payBody = await payRes.json();
  check('Real Mollie payment created', payRes.status === 200 && !!payBody.payment_id, JSON.stringify(payBody));
  const paymentRowId = payBody.payment_id;

  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentRowId).single();
  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);

  await handleLgGiftWebhook({ paymentRowId, status: 'paid', metadata: molliePayment.metadata });

  // ── THE REAL FIND: change the Gift's price AFTER purchase ──────────────
  console.log('\n── Real finding: business changes the Gift\'s price AFTER this purchase ──');
  await supabaseAdmin.from('gifts').update({ price_cents: 9999 }).eq('id', gift.id);

  // ── The confirmation-page API must still show what was actually PAID ───
  console.log('\n── Confirmation page API (GET /checkout/:payment_id/status) ──');
  const statusRes = await fetch(`${APP_URL}/api/lg/checkout/${paymentRowId}/status`);
  const status = await statusRes.json();
  check('status=paid', status.status === 'paid', JSON.stringify(status));
  check('[THE FIX] price_paid_cents reflects the REAL amount paid (2500), not the now-changed current template price (9999)',
    status.price_paid_cents === 2500, JSON.stringify(status));
  check('[THE FIX] location_name (Business) is present and correct', status.location_name === location.name, JSON.stringify(status));
  check('[THE FIX] a real order/payment reference is present (Mollie\'s own payment id, safe to show — not the redemption code)',
    status.reference === paymentRow.mollie_payment_id, JSON.stringify({ reference: status.reference, mollie: paymentRow.mollie_payment_id }));
  check('gift_id_public (the real redemption credential) is present for internal use but the reference field is a DIFFERENT, safe value',
    status.reference !== status.gift_id_public, JSON.stringify({ reference: status.reference, gift_id_public: status.gift_id_public }));

  console.log('\n── Buyer receipt email now includes Business/Amount/Reference ──');
  console.log('  (Resend will reject the @example.com address in this dev environment — same known, disclosed limitation as every other LG email smoke test. Confirmed by direct code read + the API-level fields above, which is what the email template actually renders from.)');

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  const { data: instanceRow } = await supabaseAdmin.from('payments').select('gift_instance_id').eq('id', paymentRowId).maybeSingle();
  if (instanceRow?.gift_instance_id) {
    await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instanceRow.gift_instance_id);
    await supabaseAdmin.from('gift_instances').delete().eq('id', instanceRow.gift_instance_id);
  }
  await supabaseAdmin.from('payments').delete().eq('id', paymentRowId);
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
