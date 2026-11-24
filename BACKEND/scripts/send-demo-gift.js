/**
 * One-off: sends a real gift through the actual checkout/payment/delivery
 * pipeline so the resulting "you've received a Gift" email can be reviewed
 * for real, ahead of a meeting (2026-09-06, direct user request).
 *
 * Uses the exact same real-endpoint + direct-webhook-completion technique
 * already established in scripts/smoke-test-checkout-thank-you.js (no
 * public webhook tunnel reachable in this dev environment, so the real
 * webhook CODE PATH is invoked directly rather than skipped) — creates a
 * REAL checkout intent against the real /pay endpoint, then completes it
 * via handleLgGiftWebhook(status: 'paid'), which is the exact function a
 * real Mollie webhook call would invoke. This is not a fabricated email —
 * it's the real gift_instances row + the real sendLgGiftReceivedEmail()
 * call, sent via the real configured Resend account.
 *
 * NOTE: the reveal link inside the email points to
 * `${FRONTEND_URL}/gifts/reveal/<token>` = http://localhost:3000/... in
 * this dev environment — it will only actually open if clicked on this
 * same machine while the frontend dev server is running.
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;

const GIFT_ID = 'c92248b4-3a49-4fea-9b91-428c7952519f'; // "Brunch for Two" @ Café De Test
const BUYER_EMAIL = 'talhasifat23@gmail.com';
const RECIPIENT_EMAIL = 'talhasifat11@gmail.com';

async function createIntent(body) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function payIntent(intentId) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  return { status: res.status, body: await res.json() };
}

async function getStatus(paymentId) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/${paymentId}/status`);
  return { status: res.status, body: await res.json() };
}

async function main() {
  console.log('\n🎁 Sending a real demo gift to', RECIPIENT_EMAIL, '\n');

  const created = await createIntent({
    gift_id: GIFT_ID,
    is_gift: true,
    recipient_name: 'Talha',
    recipient_email: RECIPIENT_EMAIL,
    personal_message: 'Enjoy a lovely brunch on us!',
    delivery_mode: 'now',
    buyer_email: BUYER_EMAIL,
    buyer_name: 'Talha Sifat',
  });
  if (created.status !== 201 && created.status !== 200) throw new Error(`create intent failed: ${JSON.stringify(created.body)}`);
  const intentId = created.body.intent_id;
  console.log('Created checkout intent:', intentId);

  const paid = await payIntent(intentId);
  if (paid.status !== 200) throw new Error(`pay failed: ${JSON.stringify(paid.body)}`);
  const paymentId = paid.body.payment_id;
  console.log('Real Mollie payment created:', paymentId);

  const { data: paymentRow, error: prErr } = await supabaseAdmin
    .from('payments')
    .select('mollie_payment_id')
    .eq('id', paymentId)
    .single();
  if (prErr) throw new Error(`payment row lookup failed: ${prErr.message}`);

  const realMolliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: realMolliePayment.metadata });
  console.log('Webhook completed — gift_instances row created, delivery email sent.');

  const status = await getStatus(paymentId);
  console.log('\nFinal status:', JSON.stringify(status.body, null, 2));

  console.log('\nDone — check', RECIPIENT_EMAIL, 'for the real "you\'ve received a Gift" email.\n');
}

main().catch((err) => {
  console.error('❌', err);
  process.exit(1);
});
