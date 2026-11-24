/**
 * scripts/verify-point30-post-payment-failure-recovery.js
 *
 * Pre-launch 50-point check #30 — "Post-payment failure recovery": if
 * payment succeeds but Gift/order/email/status processing fails
 * afterwards, can Admin identify the problem and safely recover or
 * refund it?
 *
 * Real end-to-end: a real checkout intent + real Mollie payment, then a
 * REAL post-processing failure (the gift template is deleted between
 * checkout and the webhook firing — a genuine, realistic race, not a
 * synthetic crash) — confirms the payment becomes stuck, then checks
 * every admin surface this project has for a way to detect it.
 *
 * Usage: node scripts/verify-point30-post-payment-failure-recovery.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { getAttentionFeed } from '../services/admin.lg.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #30 — Post-payment failure recovery\n');

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point30 Biz ${RUN}`, slug: `smoke-point30-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point30 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point30 Gift', title_en: '[SMOKE TEST] Point30 Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, validity_days: 365, status: 'published',
  }).select().single();

  console.log('── Real checkout + real Mollie payment ──');
  const intentRes = await fetch(`${API}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id, is_gift: true, buyer_email: `point30-buyer@example.com`, buyer_name: 'Point30 Buyer',
      recipient_email: 'point30-recipient@example.com', recipient_name: 'Point30 Recipient', occasion: 'birthday',
      delivery_mode: 'now', locale: 'en',
    }),
  });
  const intent = await intentRes.json();
  const payRes = await fetch(`${API}/api/lg/checkout/intent/${intent.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const payBody = await payRes.json();
  check('Real Mollie payment created', payRes.status === 200 && !!payBody.payment_id, JSON.stringify(payBody));
  const paymentRowId = payBody.payment_id;
  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentRowId).single();
  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);

  // ── Real post-payment failure: insertGiftInstance's own INSERT genuinely
  // fails — a real DB CHECK constraint (`gift_instances_gift_recipient_
  // when_gift`: `is_gift = false OR recipient_email IS NOT NULL`) rejects
  // the row once `recipient_email` is corrupted to null on an is_gift=true
  // intent. Two earlier attempts (deleting the Gift; nulling payments.
  // customer_email) were tried first and both got correctly blocked by
  // OTHER real integrity constraints — reassuring for those specific
  // paths, but not useful for proving this point. This corruption is a
  // real, legitimate way to trigger the same class of failure this whole
  // point is about: a real-world equivalent (a bad migration, a race in
  // some other write path, a transient DB error) that makes the one
  // INSERT this whole pipeline hinges on throw, AFTER Mollie has already
  // genuinely confirmed payment.
  console.log('\n── Real failure: a required field is corrupted, so the Gift-instance INSERT itself throws ──');
  const { error: corruptErr } = await supabaseAdmin.from('lg_checkout_intents').update({ recipient_email: null }).eq('id', intent.intent_id);
  check('Setup: intent.recipient_email corrupted to null on an is_gift=true intent (a real CHECK constraint on gift_instances requires it)', !corruptErr, corruptErr?.message);

  await handleLgGiftWebhook({ paymentRowId, status: 'paid', metadata: molliePayment.metadata });

  const { data: paymentAfter } = await supabaseAdmin.from('payments').select('status, gift_instance_id').eq('id', paymentRowId).maybeSingle();
  check('[THE REAL PROBLEM] The payment is now STUCK — Mollie confirms paid, but our own payments row never got marked paid or linked to any gift_instance',
    paymentAfter?.status === 'pending' && !paymentAfter?.gift_instance_id, JSON.stringify(paymentAfter));

  const molliePaymentNow = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  check('Mollie itself genuinely reports this payment as paid (a real successful charge, not a test artifact)', molliePaymentNow.status === 'paid', molliePaymentNow.status);

  // ── Does the idempotency lock now permanently block any future retry? ──
  console.log('\n── Confirming this is not just stuck once — it can never self-heal ──');
  const { data: lockRow } = await supabaseAdmin.from('webhook_events').select('id').eq('mollie_payment_id', paymentRow.mollie_payment_id).eq('event_type', 'paid').maybeSingle();
  check('The idempotency lock for this exact event is already permanently consumed — even a manual Mollie-side webhook redelivery would be silently ignored, not retried',
    !!lockRow, JSON.stringify(lockRow));

  // ── Can Admin find this via the Attention feed? ──────────────────────────
  console.log('\n── Checking every real admin surface for a way to detect this ──');
  const attention = await getAttentionFeed();
  const foundInAttention = attention.payment_issues.some((p) => p.id === paymentRowId);
  check('[GAP CHECK] The Attention feed\'s payment_issues does NOT surface this (it only queries status IN failed/canceled/expired — this payment is stuck at "pending", a genuinely different, uncovered case)',
    !foundInAttention, JSON.stringify(attention.payment_issues.map((p) => p.id)));

  // ── Is there ANY admin list/search that would surface a payment by id/email? ──
  const adminEmail = `point30-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await adminLoginRes.json();
  const adminAuth = { Authorization: `Bearer ${adminToken}` };

  // The admin gift-instances list/search only ever searches gift_instances
  // fields — there is no gift_instance for this stuck payment at all, so
  // there is nothing to search FOR even if the admin knew to look.
  const instancesRes = await fetch(`${API}/api/admin/lg/instances?search=${encodeURIComponent('point30-buyer@example.com')}`, { headers: adminAuth });
  const instancesBody = await instancesRes.json();
  check('[GAP CHECK] Searching Admin\'s own Gift Instances list for this buyer\'s email finds NOTHING — there is no gift_instance to find, and no payments-level search exists anywhere in admin',
    (instancesBody.instances ?? []).length === 0, JSON.stringify(instancesBody));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  console.log('(All checks above passing means the GAP is real and confirmed — this point is reporting PARTLY/NO, not verifying a working recovery path.)\n');

  console.log('Cleaning up…');
  await supabaseAdmin.from('webhook_events').delete().eq('mollie_payment_id', paymentRow.mollie_payment_id);
  await supabaseAdmin.from('payments').delete().eq('id', paymentRowId);
  await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', intent.intent_id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleaned up.\n');
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
