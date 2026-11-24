/**
 * Meta Conversions API (services/metaCapi.service.js, tracking option B). `fetch` is replaced by a recorder: nothing reaches Meta.
 * Run: node --test --experimental-test-module-mocks __tests__/tracking.capi.test.js
 */
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { sendPurchaseEvent, sendCompleteRegistrationEvent, sanitizeTrackingInput, hashEmail } = await import('../services/metaCapi.service.js');
const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { createCheckoutIntent } = await import('../services/lg.checkout.service.js');

const realFetch = globalThis.fetch;
let calls = [];
let fetchImpl;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function configure() {
  process.env.META_PIXEL_ID = '1234567890';
  process.env.META_CAPI_ACCESS_TOKEN = 'test-token';
}

function paymentFixture(tracking) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: '  Buyer@Stub.Invalid ', customer_name: 'Buyer', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_a', amount_cents: 5199, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', is_gift: false, currency: 'EUR', ...(tracking !== undefined ? { tracking } : {}) }]);
}
const deliver = (status = 'paid') => handleLgGiftWebhook({ paymentRowId: IDS.payment, status, metadata: {} });
const consent = { v: 1, marketing_consent: true, fbp: 'fb.1.1700000000000.123', client_user_agent: 'UA', source: { utm_source: 'instagram' } };

beforeEach(() => {
  db.reset(); emails.length = 0; seedBusiness();
  calls = [];
  fetchImpl = async () => ({ ok: true, status: 200, text: async () => '{}' });
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return fetchImpl(url, init); };
  delete process.env.META_PIXEL_ID; delete process.env.META_CAPI_ACCESS_TOKEN; delete process.env.META_CAPI_TEST_EVENT_CODE;
});
afterEach(() => { globalThis.fetch = realFetch; });

test('no env vars: a consented, verified purchase sends nothing', async () => {
  paymentFixture(consent);
  await deliver();
  assert.equal(db.rows('gift_instances').length, 1);
  assert.equal(calls.length, 0);
});

test('env set but no marketing consent: nothing is sent (no tracking, or consent false)', async () => {
  configure();
  paymentFixture(undefined);
  await deliver();
  assert.equal(calls.length, 0);

  db.reset(); seedBusiness();
  paymentFixture({ v: 1, marketing_consent: false, analytics_consent: true });
  await deliver();
  assert.equal(db.rows('gift_instances').length, 1);
  assert.equal(calls.length, 0);
});

test('consent: exactly one Purchase, hashed email, event_id = payment row id, no plain email anywhere', async () => {
  configure();
  paymentFixture(consent);
  await deliver();
  await deliver(); // a repeated webhook must not report the purchase twice
  assert.equal(calls.length, 1);
  const { url, body } = calls[0];
  assert.equal(url, 'https://graph.facebook.com/v23.0/1234567890/events');
  assert.equal(body.access_token, 'test-token');
  const [event] = body.data;
  assert.equal(event.event_name, 'Purchase');
  assert.equal(event.event_id, IDS.payment);
  assert.equal(event.action_source, 'website');
  assert.deepEqual(event.user_data.em, [sha('buyer@stub.invalid')]);
  assert.equal(event.user_data.fbp, consent.fbp);
  assert.equal(event.custom_data.value, 51.99);
  assert.equal(event.custom_data.currency, 'EUR');
  assert.deepEqual(event.custom_data.content_ids, [IDS.gift]);
  assert.ok(!JSON.stringify(body).toLowerCase().includes('buyer@stub.invalid'));
});

test('a Meta failure (network error or HTTP 500) never throws and never breaks issuance', async () => {
  configure();
  paymentFixture(consent);
  fetchImpl = async () => { throw new Error('network down'); };
  await deliver();
  assert.equal(db.rows('gift_instances').length, 1);
  assert.equal(db.rows('payments').find((p) => p.id === IDS.payment).status, 'paid');
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail').length, 1);

  fetchImpl = async () => ({ ok: false, status: 500, text: async () => 'boom' });
  const r = await sendPurchaseEvent({ paymentRow: { customer_email: 'a@b.c', amount_cents: 100 }, intent: { id: 'x', tracking: consent }, paymentRowId: 'p1' });
  assert.deepEqual(r, { sent: false, reason: 'error' });
});

test('a failed tracking read (column missing before migration 217) is treated as no consent', async () => {
  configure();
  db.failNext.lg_checkout_intents = { select: { code: '42703', message: 'column lg_checkout_intents.tracking does not exist' } };
  const r = await sendPurchaseEvent({ paymentRow: { customer_email: 'a@b.c', amount_cents: 100 }, intent: { id: IDS.intent }, paymentRowId: 'p1' });
  assert.deepEqual(r, { sent: false, reason: 'no_consent' });
  assert.equal(calls.length, 0);
});

test('CompleteRegistration: only with env + consent, hashed email, business event id', async () => {
  assert.deepEqual(await sendCompleteRegistrationEvent({ partnerId: 'p-1', email: 'Owner@X.nl', tracking: consent }), { sent: false, reason: 'not_configured' });
  configure();
  assert.deepEqual(await sendCompleteRegistrationEvent({ partnerId: 'p-1', email: 'Owner@X.nl', tracking: { marketing_consent: false } }), { sent: false, reason: 'no_consent' });
  assert.deepEqual(await sendCompleteRegistrationEvent({ partnerId: 'p-1', email: 'Owner@X.nl', tracking: null }), { sent: false, reason: 'no_consent' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await sendCompleteRegistrationEvent({ partnerId: 'p-1', email: 'Owner@X.nl', tracking: consent }), { sent: true });
  const [event] = calls[0].body.data;
  assert.equal(event.event_name, 'CompleteRegistration');
  assert.equal(event.event_id, 'business_signup:p-1');
  assert.deepEqual(event.user_data.em, [hashEmail('owner@x.nl')]);
  assert.ok(!JSON.stringify(calls[0].body).includes('Owner@X.nl'));
});

test('sanitizeTrackingInput: device identifiers only with marketing consent; source kept and trimmed', () => {
  const req = { ip: '203.0.113.9', get: (h) => (h === 'user-agent' ? 'Mozilla' : undefined) };
  assert.equal(sanitizeTrackingInput(undefined, req), null);
  assert.equal(sanitizeTrackingInput('x', req), null);
  const anon = sanitizeTrackingInput({ marketing_consent: false, fbp: 'fb.1', utm_source: ' qr-poster ', qr: 'loc-a' }, req);
  assert.equal(anon.marketing_consent, false);
  assert.deepEqual(anon.source, { utm_source: 'qr-poster', qr: 'loc-a' });
  assert.equal(anon.fbp, undefined);
  assert.equal(anon.client_ip_address, undefined);
  const yes = sanitizeTrackingInput({ marketing_consent: true, fbp: 'fb.1', fbc: 'fb.1.c', utm_campaign: 'x'.repeat(500) }, req);
  assert.equal(yes.fbp, 'fb.1');
  assert.equal(yes.client_ip_address, '203.0.113.9');
  assert.equal(yes.client_user_agent, 'Mozilla');
  assert.equal(yes.source.utm_campaign.length, 200);
});

test('checkout intent: tracking is saved when sent, and a missing column retries the insert without it', async () => {
  const gift = db.rows('gifts').find((g) => g.id === IDS.gift);
  const withTracking = await createCheckoutIntent({ gift, buyerEmail: 'b@stub.invalid', tracking: { v: 1, marketing_consent: true } });
  assert.equal(db.rows('lg_checkout_intents').find((r) => r.id === withTracking.id).tracking.marketing_consent, true);

  const without = await createCheckoutIntent({ gift, buyerEmail: 'b@stub.invalid' });
  assert.equal('tracking' in db.rows('lg_checkout_intents').find((r) => r.id === without.id), false);

  db.failNext.lg_checkout_intents = { insert: { code: 'PGRST204', message: "Could not find the 'tracking' column of 'lg_checkout_intents' in the schema cache" } };
  const fallback = await createCheckoutIntent({ gift, buyerEmail: 'b@stub.invalid', tracking: { v: 1, marketing_consent: true } });
  assert.ok(fallback?.id);
  assert.equal('tracking' in db.rows('lg_checkout_intents').find((r) => r.id === fallback.id), false);
});
