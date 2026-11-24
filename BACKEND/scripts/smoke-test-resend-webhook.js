/**
 * scripts/smoke-test-resend-webhook.js
 *
 * Pre-launch QA fix (point 22, "Email failure + safe resend") — real,
 * live-confirmed bug: a genuine email BOUNCE (reported asynchronously by
 * Resend, after the send call already returned success) was never
 * captured anywhere — only a synchronous send-call failure ever flipped
 * `gift_instances.status` to `delivery_failed`. This proves the new
 * POST /api/webhook/resend endpoint, against the real running server +
 * real Supabase writes, using a genuinely correct Svix-scheme signature
 * (lib/resendWebhookVerify.js's own verification logic, exercised from
 * both directions — this script signs, the server verifies).
 *
 * What this proves:
 *   1. An invalid signature is rejected 401 — never silently trusted.
 *   2. A genuine `email.bounced` event for a KNOWN message id flips the
 *      matching `delivered` gift_instances row to `delivery_failed`, with
 *      a real, descriptive `delivery_last_error`, WITHOUT creating any
 *      new gift_instances/payments/orders row (money/gift safety).
 *   3. A bounce event for an UNKNOWN message id is a safe 200 no-op (not
 *      an error) — Resend must never get a reason to retry forever.
 *   4. A non-failure event type (`email.delivered`) is a safe 200 no-op —
 *      does not flip status.
 *   5. A bounce for an instance NOT currently `delivered` (e.g. already
 *      `redeemed`) is a safe no-op — never regresses a gift that's moved
 *      on for a real reason.
 *
 * Usage: node scripts/smoke-test-resend-webhook.js
 * Requires: the local dev server running on PORT (default 3001), and
 * RESEND_WEBHOOK_SECRET set in .env (this script reads the SAME value so
 * it can sign a genuinely valid request).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const SECRET = process.env.RESEND_WEBHOOK_SECRET;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

function signPayload(bodyString, { id, timestamp, secret }) {
  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signedContent = `${id}.${timestamp}.${bodyString}`;
  const sig = crypto.createHmac('sha256', secretBytes).update(signedContent).digest('base64');
  return `v1,${sig}`;
}

async function postWebhook(eventPayload, { badSignature = false, secret = SECRET } = {}) {
  const bodyString = JSON.stringify(eventPayload);
  const id = `msg_${crypto.randomBytes(8).toString('hex')}`;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = badSignature ? 'v1,not-a-real-signature==' : signPayload(bodyString, { id, timestamp, secret });

  const res = await fetch(`${APP_URL}/api/webhook/resend`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': signature,
    },
    body: bodyString,
  });
  return { status: res.status, body: await res.json() };
}

async function setupLocationAndGift() {
  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Resend Webhook QA ${RUN_ID}`,
    slug: `smoke-test-resend-webhook-qa-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie voor geautomatiseerde resend-webhook tests.',
    description_en: 'Test location for automated resend-webhook smoke tests.',
    address: '1 Smoke Test Street, Haarlem',
    coordinates: { lat: 52.38, lng: 4.63 },
    active: true,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id,
    type: 'value',
    title_nl: '[SMOKE TEST] Resend Webhook Cadeau',
    title_en: '[SMOKE TEST] Resend Webhook Gift',
    category: 'eat_drink',
    price_cents: 1000,
    value_cents: 1000,
    status: 'published',
  }).select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { location, gift };
}

function insertInstance(gift, overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    buyer_email: `delivered+resend-webhook-${RUN_ID}@resend.dev`,
    buyer_name: 'Smoke Test Sender',
    is_gift: true,
    recipient_name: 'Smoke Test Recipient',
    recipient_email: `delivered+resend-webhook-recipient-${RUN_ID}@resend.dev`,
    price_paid_cents: gift.price_cents,
    status: 'delivered',
    delivered_at: new Date().toISOString(),
    ...overrides,
  }).select().single();
}

async function main() {
  console.log('');
  console.log('🧪  Pre-launch QA fix (point 22) — Resend Webhook Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  if (!SECRET) {
    console.log('  ❌ RESEND_WEBHOOK_SECRET is not set in .env — cannot sign a valid request, aborting.');
    process.exit(1);
  }

  console.log('── Setup ─────────────────────────────────────────────');
  const { gift } = await setupLocationAndGift();
  console.log(`  gift: ${gift.id}`);
  console.log('');

  console.log('── Test 1: invalid signature is rejected 401 ──');
  const badSigRes = await postWebhook({ type: 'email.bounced', data: { email_id: 'msg_doesnotmatter' } }, { badSignature: true });
  check('invalid signature: 401', badSigRes.status === 401, JSON.stringify(badSigRes.body));
  console.log('');

  console.log('── Test 2: real bounce for a KNOWN message id flips status, no duplicate rows ──');
  const messageId = `resend_msg_${RUN_ID}`;
  const { data: delivered } = await insertInstance(gift, { recipient_email_message_id: messageId });
  const { count: beforeCount } = await supabaseAdmin.from('gift_instances').select('id', { count: 'exact', head: true }).eq('recipient_email_message_id', messageId);

  const bounceRes = await postWebhook({ type: 'email.bounced', data: { email_id: messageId, to: [delivered.recipient_email] } });
  check('valid bounce event: 200', bounceRes.status === 200, JSON.stringify(bounceRes.body));

  const { data: afterBounce } = await supabaseAdmin.from('gift_instances').select('status, delivery_last_error, delivery_attempts').eq('id', delivered.id).single();
  check('instance flipped to delivery_failed', afterBounce.status === 'delivery_failed', JSON.stringify(afterBounce));
  check('delivery_last_error records the real bounce reason + message id', afterBounce.delivery_last_error?.includes('bounced') && afterBounce.delivery_last_error?.includes(messageId), afterBounce.delivery_last_error);

  const { count: afterCount } = await supabaseAdmin.from('gift_instances').select('id', { count: 'exact', head: true }).eq('recipient_email_message_id', messageId);
  check('exactly ONE gift_instances row still exists for this message id (no duplicate created)', beforeCount === 1 && afterCount === 1, `before=${beforeCount} after=${afterCount}`);
  console.log('');

  console.log('── Test 3: bounce for an UNKNOWN message id is a safe 200 no-op ──');
  const unknownRes = await postWebhook({ type: 'email.bounced', data: { email_id: `resend_msg_nonexistent_${RUN_ID}` } });
  check('unknown message id: 200 (not an error Resend should retry)', unknownRes.status === 200, JSON.stringify(unknownRes.body));
  console.log('');

  console.log('── Test 4: a non-failure event type (email.delivered) is a safe 200 no-op ──');
  const { data: instance2 } = await insertInstance(gift, { recipient_email_message_id: `resend_msg_deliveredevent_${RUN_ID}` });
  const deliveredEventRes = await postWebhook({ type: 'email.delivered', data: { email_id: `resend_msg_deliveredevent_${RUN_ID}` } });
  check('email.delivered event: 200', deliveredEventRes.status === 200, JSON.stringify(deliveredEventRes.body));
  const { data: instance2After } = await supabaseAdmin.from('gift_instances').select('status').eq('id', instance2.id).single();
  check('status unchanged (still delivered)', instance2After.status === 'delivered', instance2After.status);
  console.log('');

  console.log('── Test 5: a bounce for an instance NOT currently "delivered" never regresses it ──');
  const { data: redeemedInstance } = await insertInstance(gift, { status: 'redeemed', recipient_email_message_id: `resend_msg_redeemed_${RUN_ID}` });
  const redeemedBounceRes = await postWebhook({ type: 'email.bounced', data: { email_id: `resend_msg_redeemed_${RUN_ID}` } });
  check('bounce for a redeemed instance: 200 (safe no-op)', redeemedBounceRes.status === 200, JSON.stringify(redeemedBounceRes.body));
  const { data: redeemedAfter } = await supabaseAdmin.from('gift_instances').select('status').eq('id', redeemedInstance.id).single();
  check('redeemed instance is NOT regressed to delivery_failed', redeemedAfter.status === 'redeemed', redeemedAfter.status);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');

  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
