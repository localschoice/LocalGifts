/**
 * scripts/verify-point6-refund-handling.js
 *
 * Client follow-up, pre-launch checklist #6 "Refund handling": full refunds
 * are the launch requirement — confirm they correctly update Gift/payment
 * status AND remove any refunded redeemable value (not just flip status).
 *
 * Real, live: a real Value gift instance with a real balance, a real full
 * refund through executeRefund (no Mollie network call — mocked at the
 * mollieClient boundary, same pattern smoke-test-refunds.js already uses),
 * then re-reads the row directly plus the real staff "Check" endpoint
 * (GET /api/lg/scan/location/:scan_token/gift/:gift_id_public) — the exact
 * surface that was found to still display the stale pre-refund balance.
 *
 * Usage: node scripts/verify-point6-refund-handling.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { executeRefund } from '../services/lg.refund.service.js';
import { ACTOR_TYPE } from '../constants/auditEvents.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #6 — Refund handling (full refund correctness)\n');

  const scanToken = crypto.randomBytes(32).toString('hex');
  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point6 Biz ${RUN}`, slug: `smoke-point6-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 St', active: true,
    scan_token: scanToken, order_active: false, book_active: false,
  }).select().single();
  if (locErr) throw new Error(`location insert: ${locErr.message}`);
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point6 Gift', title_en: '[SMOKE TEST] Point6 Gift',
    category: 'eat_drink', price_cents: 3000, value_cents: 3000, status: 'published',
  }).select().single();
  const { data: payment, error: payErr } = await supabaseAdmin.from('payments').insert({
    mollie_payment_id: `tr_smoke_point6_${RUN}`, product: 'lg_gift',
    customer_email: `point6-buyer-${RUN}@example.com`, customer_name: 'Smoke Test Buyer',
    pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(),
    amount_cents: 3000, original_amount: 30, discount_amount: 0,
    status: 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString(),
  }).select().single();
  if (payErr) throw new Error(`payment insert: ${payErr.message}`);
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+point6-${RUN}@resend.dev`, is_gift: false,
    value_cents: 3000, balance_cents: 3000, price_paid_cents: 3000,
    status: 'delivered', delivered_at: new Date().toISOString(), payment_id: payment.id,
  }).select().single();
  await supabaseAdmin.from('payments').update({ gift_instance_id: instance.id }).eq('id', payment.id);

  console.log('── Before refund: real balance sitting on the row ──');
  const { data: before } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', instance.id).single();
  check('Pre-refund balance is the full €30.00', before.balance_cents === 3000, before.balance_cents);

  console.log('\n── Real full refund (Mollie call mocked, everything else real) ──');
  const originalCreate = mollieClient.paymentRefunds.create;
  mollieClient.paymentRefunds.create = async () => ({ id: `re_smoke_point6_${RUN}` });
  let refundResult;
  try {
    refundResult = await executeRefund(instance.id, { actorId: null, actorType: ACTOR_TYPE.ADMIN, partnerId: null, reason: '[SMOKE TEST] point 6 verification' });
  } finally {
    mollieClient.paymentRefunds.create = originalCreate;
  }
  check('[CORE] Refund result reports status=refunded', refundResult.status === 'refunded', refundResult.status);
  check('[CORE] Refund result reports balance_cents=0 immediately', refundResult.balance_cents === 0, refundResult.balance_cents);

  console.log('\n── Re-read the row directly — the actual DB state, not just the call return value ──');
  const { data: after } = await supabaseAdmin.from('gift_instances').select('status, balance_cents, refunded_amount_cents').eq('id', instance.id).single();
  check('[CORE] Gift status is REFUNDED in the DB', after.status === 'refunded', after.status);
  check('[CORE] Redeemable balance is fully removed (balance_cents=0) in the DB', after.balance_cents === 0, after.balance_cents);
  check('refunded_amount_cents equals the full price paid', after.refunded_amount_cents === 3000, after.refunded_amount_cents);

  const { data: paymentAfter } = await supabaseAdmin.from('payments').select('status').eq('id', payment.id).single();
  check('[CORE] Payment status is updated to refunded', paymentAfter.status === 'refunded', paymentAfter.status);

  console.log('\n── The real staff "Check" endpoint no longer implies redeemable value remains ──');
  const checkRes = await fetch(`${API}/api/lg/scan/location/${scanToken}/gift/${giftIdPublic}`);
  const checkBody = await checkRes.json();
  check('Check endpoint reports live_eligibility=terminal (redemption correctly blocked)', checkBody.live_eligibility === 'terminal', JSON.stringify(checkBody));
  check('[CORE] Check endpoint no longer shows a stale non-zero balance for the refunded gift', checkBody.balance_cents === 0, JSON.stringify(checkBody));

  console.log('\n── Redemption is genuinely blocked, not just visually ──');
  const redeemRes = await fetch(`${API}/api/lg/scan/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ scan_token: scanToken, gift_id_public: giftIdPublic, amount_cents: 100 }),
  });
  check('[CORE] A redemption attempt against the refunded gift is rejected (not 200)', redeemRes.status !== 200, redeemRes.status);

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('payments').delete().eq('id', payment.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
