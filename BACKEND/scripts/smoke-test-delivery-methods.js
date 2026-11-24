/**
 * scripts/smoke-test-delivery-methods.js
 *
 * #52 update (client, 15 Oct 2026), part C - live checks of: the three delivery methods (share / now / scheduled), the
 * Classic/Wrapped card choice, and the final pricing (one fixed EUR 1.99 card fee + optional EUR 0.99 video, no other fee).
 * Same technique as smoke-test-checkout-thank-you.js: real backend + real Mollie test-mode payment creation, the paid step
 * completed through the real webhook handler. Writes "[SMOKE TEST]" rows (not cleaned up, matching the repo convention).
 *
 * Usage: node scripts/smoke-test-delivery-methods.js   (backend on PORT, default 3001)
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-delivery-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-delivery-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const createIntent = (b) => call('POST', '/api/lg/checkout/intent', b);
const patchIntent = (id, b) => call('PATCH', `/api/lg/checkout/intent/${id}`, b);
const pay = (id, b = {}) => call('POST', `/api/lg/checkout/intent/${id}/pay`, b, { 'Idempotency-Key': crypto.randomUUID() });
const status = (paymentId) => call('GET', `/api/lg/checkout/${paymentId}/status`);
async function complete(paymentId) {
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
}

const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Delivery methods ${RUN}`, slug: `smoke-test-delivery-methods-${RUN}`, category: 'Bar & Café',
  description_nl: 'Test', description_en: 'Test', address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink',
  price_cents: 6900, offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published',
}).select().single();

const base = { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER };

console.log('\n-- Card choice --');
let r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT });
check('default card is Classic', r.status === 201 && r.body.card_style === 'classic', JSON.stringify(r.body));
const wrappedOn = ((await call('GET', '/api/lg/wrapped/vibes')).body.enabled === true);
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'wrapped' });
check(wrappedOn ? 'Wrapped is accepted while Gift Wrapped is switched on' : 'Wrapped is refused until Gift Wrapped ships (400)', wrappedOn ? (r.status === 201 && r.body.card_style === 'wrapped' && r.body.service_fee_cents === 199) : r.status === 400, JSON.stringify(r.body));
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'fancy' });
check('unknown card style is refused (400)', r.status === 400, JSON.stringify(r.body));
r = await createIntent({ ...base, delivery_mode: 'carrier-pigeon', recipient_email: RECIPIENT });
check('unknown delivery method is refused (400)', r.status === 400, JSON.stringify(r.body));

console.log('\n-- Pricing --');
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT });
check('a gift to someone: 69.00 + 1.99 Gift Card = 70.99, and no other fee', r.body.amount_cents === 7099 && r.body.service_fee_cents === 199 && r.body.video_fee_cents === 0, JSON.stringify(r.body));
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT, video_message_url: 'https://example.com/v.mp4' });
check('a video the server never validated cannot be attached, so it can never be charged (the validated +0.99 path is in smoke-test-wrapped.js)', r.status === 400 && r.body.code === 'video_not_validated', JSON.stringify(r.body));
r = await createIntent({ gift_id: gift.id, is_gift: false, buyer_email: BUYER });
check('buying for yourself has no card and pays NO fee: 69.00 only (client 22 Oct 2026)', r.body.amount_cents === 6900 && r.body.service_fee_cents === 0 && r.body.video_fee_cents === 0, JSON.stringify(r.body));

console.log('\n-- Send now / scheduled still need a confirmed recipient email --');
r = await createIntent({ ...base, delivery_mode: 'now' });
check('now without a recipient email cannot even be created (the database requires it)', r.status !== 201, JSON.stringify(r.body));
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT });
let blocked = await pay(r.body.intent_id);
check('now without the typed-twice confirmation cannot be paid (400)', blocked.status === 400 && blocked.body.error === 'recipient_email_not_confirmed', JSON.stringify(blocked.body));
r = await createIntent({ ...base, delivery_mode: 'scheduled', recipient_email: RECIPIENT, scheduled_at: new Date(Date.now() - 3600e3).toISOString() });
check('scheduled in the past is refused (400)', r.status === 400, JSON.stringify(r.body));

console.log('\n-- Share yourself --');
r = await createIntent({ ...base, delivery_mode: 'share', recipient_email: 'ignored@example.com' });
check('share intent created (201), no recipient email stored', r.status === 201 && r.body.delivery_mode === 'share' && r.body.recipient_email === null, JSON.stringify(r.body));
const shareIntent = r.body.intent_id;
const edited = await patchIntent(shareIntent, { ...base, delivery_mode: 'share', personal_message: 'Enjoy!' });
check('share intent can be edited (200)', edited.status === 200 && edited.body.delivery_mode === 'share', JSON.stringify(edited.body));
const shareBuyerPay = await pay(shareIntent); // no recipient email confirmation needed
check('share can be paid without a recipient email or confirmation', shareBuyerPay.status === 200 && !!shareBuyerPay.body.checkoutUrl, JSON.stringify(shareBuyerPay.body));
const pending = await status(shareBuyerPay.body.payment_id);
check('before payment completes: pending, and the link is NOT given out', pending.body.status === 'pending' && !pending.body.secure_token, JSON.stringify(pending.body));
await complete(shareBuyerPay.body.payment_id);
const paid = await status(shareBuyerPay.body.payment_id);
check('paid share: the buyer gets the gift link to share', paid.body.status === 'paid' && paid.body.delivery_mode === 'share' && typeof paid.body.secure_token === 'string' && paid.body.secure_token.length > 20, JSON.stringify(paid.body));
check('paid share: the redemption code is still never returned', !paid.body.gift_id_public, JSON.stringify(paid.body));
const { data: inst } = await supabaseAdmin.from('gift_instances').select('delivery_mode, status, delivered_at, recipient_email, card_style, price_paid_cents, expires_at').eq('payment_id', shareBuyerPay.body.payment_id).single();
check('instance: share, delivered right away, no recipient email, Classic', inst.delivery_mode === 'share' && inst.status === 'delivered' && !!inst.delivered_at && inst.recipient_email === null && inst.card_style === 'classic', JSON.stringify(inst));
check('instance: the gift price is untouched (69.00), fee not mixed in', inst.price_paid_cents === 6900, String(inst.price_paid_cents));
const { count: attempts } = await supabaseAdmin.from('gift_delivery_attempts').select('id', { count: 'exact', head: true }).eq('gift_instance_id', (await supabaseAdmin.from('gift_instances').select('id').eq('payment_id', shareBuyerPay.body.payment_id).single()).data.id);
check('no email delivery attempt was made for a shared gift', (attempts ?? 0) === 0, String(attempts));

console.log('\n-- Send now keeps keeping the link from the buyer (Review #21) --');
r = await createIntent({ ...base, delivery_mode: 'now', recipient_email: RECIPIENT });
const nowPay = await pay(r.body.intent_id, { recipient_email_confirm: RECIPIENT });
check('now is payable once confirmed', nowPay.status === 200, JSON.stringify(nowPay.body));
await complete(nowPay.body.payment_id);
const nowPaid = await status(nowPay.body.payment_id);
check('paid now: no gift link for the sender', nowPaid.body.status === 'paid' && !nowPaid.body.secure_token, JSON.stringify(nowPaid.body));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
