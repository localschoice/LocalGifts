/**
 * Client confirmed answers, 30 Nov 2026 (LocalGifts_Confirmed_Answers.pdf): refund amounts (8) and the business's share (7), refund statuses
 * for the customer (6), resend only to the original recipient (11), sender previews never open a Gift (9), review invitation cadence (5).
 * Mollie and email are mocked; nothing here can reach a network.
 * Run: node --test --experimental-test-module-mocks __tests__/answers30nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, emails, mollie, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { getSaleDetailForLocation, correctDeliveryForLocation } = await import('../services/business.lg.sales.service.js');
const { refundInstanceForPartner } = await import('../services/business.lg.refund.service.js');
const { computeRefundQuote } = await import('../services/lg.saleActions.service.js');
const { handleResendEmailEvent } = await import('../services/resendWebhook.service.js');
const { withRefundState } = await import('../services/lg.customer.service.js');
const { isReviewInviteRedemption } = await import('../services/lg.review.service.js');
const { getRevealShareByToken } = await import('../services/lg.purchaseFlow.service.js');

const OWNER = { role: 'owner', refundPermission: true };
const ownerActor = { actorId: 'owner-1', actorType: 'business_owner', partnerId: IDS.partner };
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
const attempts = (id) => db.rows('gift_refund_attempts').filter((a) => a.gift_instance_id === id);
const detail = (g) => getSaleDetailForLocation(g.id, IDS.location, OWNER);
const refund = (g, opts = {}) => refundInstanceForPartner(g.id, IDS.location, IDS.partner, ownerActor, null, { viewer: OWNER, ...opts });

let serial = 0;
/** €50 Gift + €1.99 Gift service + €0.99 video + €0.32 payment costs = €53.30, sent by email. */
function sale(over = {}, intentOver = {}) {
  const now = new Date().toISOString();
  const g = seedInstance({
    is_gift: true, created_at: now, delivered_at: now, recipient_name: 'Liz', recipient_email: 'liz@stub.invalid', delivery_mode: 'now',
    recipient_email_message_id: `msg-${serial}`, video_message_url: 'https://stub.invalid/v.mp4', ...over,
  });
  serial += 1;
  const id = `intent-30-${serial}`;
  db.seed('lg_checkout_intents', [{ id, amount_cents: 5330, service_fee_cents: 199, video_fee_cents: 99, payment_fee_cents: 32, ...intentOver }]);
  Object.assign(db.rows('payments').find((p) => p.id === g.payment_id), { checkout_intent_id: id, paid_at: now });
  return g;
}
const markDelivered = (g) => handleResendEmailEvent({ type: 'email.delivered', data: { email_id: g.recipient_email_message_id } });

beforeEach(() => { db.reset(); mollie.reset(); emails.length = 0; seedBusiness(); });

// ─── Answer 8: refund amounts ───────────────────────────────────────────────

test('answer 8: nothing delivered: the full transaction comes back (Gift, Gift service, video, payment costs)', async () => {
  const g = sale();
  const { actions } = await detail(g);
  assert.deepEqual(
    [actions.refund_quote.refund_cents, actions.refund_quote.retained_gift_service_fee_cents, actions.refund_quote.retained_video_fee_cents],
    [5330, 0, 0],
  );
  await refund(g, { expectedRefundCents: 5330 });
  assert.equal(mollie.createCalls[0].amount.value, '53.30');
  const [a] = attempts(g.id);
  assert.deepEqual([a.amount_cents, a.service_fee_cents, a.video_fee_cents, a.payment_fee_cents], [5330, 199, 99, 32]);
  assert.equal(row(g.id).refunded_amount_cents, 5000, 'answer 7: only the Gift value counts against the business');
  assert.equal(row(g.id).status, 'refunded');
});

test('answer 8: Reveal delivered with its video: Gift service and video kept, Gift value and payment costs returned', async () => {
  const g = sale();
  await markDelivered(g);
  const { actions } = await detail(g);
  assert.deepEqual(
    [actions.refund_quote.refund_cents, actions.refund_quote.retained_gift_service_fee_cents, actions.refund_quote.retained_video_fee_cents, actions.refund_quote.video_delivered],
    [5032, 199, 99, true],
  );
  await refund(g, { expectedRefundCents: 5032 });
  assert.equal(mollie.createCalls[0].amount.value, '50.32');
  assert.equal(row(g.id).refunded_amount_cents, 5000);
  const sale30 = await detail(g);
  const done = sale30.timeline.at(-1);
  assert.deepEqual([done.type, done.retained_service_fee_cents, done.retained_video_fee_cents], ['refunded', 199, 99]);
});

test('answer 8: a video fee paid but no video on the Gift is returned even when the Reveal was delivered', async () => {
  const g = sale({ video_message_url: null });
  await markDelivered(g);
  const { actions } = await detail(g);
  assert.deepEqual([actions.refund_quote.retained_gift_service_fee_cents, actions.refund_quote.retained_video_fee_cents, actions.refund_quote.refund_cents], [199, 0, 5131]);
});

test('answer 8: an opened Gift counts as delivered (answer 9), and the amounts are the order\'s own', () => {
  const instance = { price_paid_cents: 2500, video_message_url: null };
  const q = computeRefundQuote(instance, { amount_cents: 2500 + 150 + 0 + 0, service_fee_cents: 150 }, true);
  assert.deepEqual([q.retained_gift_service_fee_cents, q.refund_cents], [150, 2500], 'a different stored fee is used as stored');
  const none = computeRefundQuote(instance, null, true);
  assert.deepEqual([none.paid_cents, none.retained_gift_service_fee_cents, none.refund_cents], [2500, 0, 2500], 'an order without stored fees keeps nothing');
});

test('answer 8: a partly used Gift stays outside the standard refund', async () => {
  const g = sale({ type: 'value', value_cents: 5000, balance_cents: 5000 });
  const { redeemGiftInstance } = await import('../services/lg.scan.service.js');
  assert.equal((await redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents: 1000, locationId: IDS.location, device: 't' })).result, 'success');
  const { actions } = await detail(g);
  assert.deepEqual([actions.can_refund, actions.refund_unavailable], [false, 'partially_redeemed']);
});

test('answer 8: without migration 247 the fees are folded into the Gift service column, the business still loses only the Gift value', async () => {
  const g = sale();
  const realFrom = db.client.from;
  db.client.from = (t) => {
    const q = realFrom(t);
    if (t !== 'gift_refund_attempts') return q;
    const insert = q.insert.bind(q);
    q.insert = (p) => (('video_fee_cents' in p) ? Object.assign(q, { run: () => ({ data: null, error: { code: '42703', message: 'column video_fee_cents does not exist' } }) }) : insert(p));
    return q;
  };
  await refund(g);
  db.client.from = realFrom;
  const [a] = attempts(g.id);
  assert.deepEqual([a.amount_cents, a.service_fee_cents, a.video_fee_cents ?? null], [5330, 330, null]);
  assert.equal(row(g.id).refunded_amount_cents, 5000);
});

// ─── Answer 6: "Refunded" only after the provider's confirmation ────────────

test('answer 6: a refund Mollie has not confirmed reads pending, never refunded', async () => {
  const g = sale();
  mollie.createImpl = async (args) => ({ id: 're_pending', status: 'pending', metadata: args.metadata });
  await refund(g);
  assert.equal(row(g.id).refund_lock, 'pending');
  assert.notEqual(row(g.id).status, 'refunded');
  const customer = withRefundState({ ...row(g.id) });
  assert.deepEqual([customer.refund_pending, 'refund_lock' in customer], [true, false]);
  assert.equal(withRefundState({ status: 'refunded', refund_lock: null }).refund_pending, false);
  assert.equal(withRefundState({ status: 'delivered', refund_lock: 'chargeback' }).refund_pending, false, 'a chargeback hold is not a refund');
  assert.equal(withRefundState({ status: 'delivered', refund_lock: 'failed' }).refund_pending, true, 'money not returned yet');
});

// ─── Answer 11: resend only to the original recipient ───────────────────────

test('answer 11: a business cannot change the recipient address; a plain resend still goes to the original one', async () => {
  const g = sale();
  await assert.rejects(
    correctDeliveryForLocation(g.id, IDS.location, { actorId: 'owner-1', actorType: 'business_owner' }, 'someone-else@stub.invalid'),
    (e) => e.code === 'recipient_change_admin_only' && e.status === 403,
  );
  assert.equal(row(g.id).recipient_email, 'liz@stub.invalid');
});

// ─── Answer 9: a sender's preview never opens the Gift ──────────────────────

test('answer 9: the shared Reveal page (sender preview link) reads only, it never sets an opening or delivery', async () => {
  const g = sale({ reveal_share_token: 'share-token-30' });
  const before = { ...row(g.id) };
  await getRevealShareByToken('share-token-30').catch(() => null);
  const after = row(g.id);
  assert.deepEqual([after.revealed_at ?? null, after.delivered_at, after.status], [before.revealed_at ?? null, before.delivered_at, before.status]);
});

// ─── Answer 5: invitation cadence ───────────────────────────────────────────

test('answer 5: invitations after the 1st, 3rd, 5th ... successful redemption only', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(isReviewInviteRedemption), [false, true, false, true, false, true, false, true]);
});
