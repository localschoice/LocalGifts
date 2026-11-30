/**
 * Refund & Resend | Business (client spec 26 Nov 2026), section 10 "Mandatory acceptance tests". Mollie and email are mocked; nothing
 * here can reach a network.
 * Run: node --test --experimental-test-module-mocks __tests__/refundResend.27nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, emails, mollie, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { getSaleDetailForLocation, resendGiftForLocation } = await import('../services/business.lg.sales.service.js');
const { resendGift } = await import('../controllers/business.lg.sales.controller.js');
const { refundGiftInstance } = await import('../controllers/business.lg.refund.controller.js');
const { refundInstanceForPartner } = await import('../services/business.lg.refund.service.js');
const { refundDeadline, evaluateSaleActions, computeRefundQuote, dutchPublicHolidays } = await import('../services/lg.saleActions.service.js');
const { executeRefund, reconcileRefund, reconcileStaleRefunds, releaseRefundLock } = await import('../services/lg.refund.service.js');
const { redeemGiftInstance, getGiftInstanceForScan } = await import('../services/lg.scan.service.js');
const { handleResendEmailEvent } = await import('../services/resendWebhook.service.js');

const OWNER = { role: 'owner', refundPermission: true };
const ownerActor = { actorId: 'owner-1', actorType: 'business_owner', partnerId: IDS.partner };
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
const attempts = (id) => db.rows('gift_refund_attempts').filter((a) => a.gift_instance_id === id);
const auditOf = (id, action) => db.rows('audit_events').filter((a) => a.entity_id === id && (!action || a.action === action));
const detail = (g, viewer = OWNER) => getSaleDetailForLocation(g.id, IDS.location, viewer);
const types = (sale) => sale.timeline.map((e) => e.type);
const refuse = (message) => Object.assign(new Error(message), { statusCode: 422 });
const redeem = (g, amount_cents) => redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents, locationId: IDS.location, device: 'test' });
const refund = (g, opts = {}) => refundInstanceForPartner(g.id, IDS.location, IDS.partner, ownerActor, null, { viewer: OWNER, ...opts });
const resend = (g, now) => resendGiftForLocation(g.id, IDS.location, OWNER, ownerActor, now);
const sentEmails = () => emails.filter((e) => e.name === 'sendLgGiftReceivedEmail');

let intentSerial = 0;
/** €50 Gift + €1.99 Gift service = €51.99, bought now and sent to a recipient by email. */
function giftSale(over = {}, intentOver = {}) {
  const now = new Date().toISOString();
  const g = seedInstance({
    is_gift: true, created_at: now, delivered_at: now, recipient_name: 'Liz', recipient_email: 'liz@stub.invalid', buyer_name: 'Liza',
    delivery_mode: 'now', recipient_email_message_id: 'msg-1', personal_message: 'Fijne dag', card_template_id: 'card-1', video_message_url: 'https://stub.invalid/v.mp4',
    ...over,
  });
  intentSerial += 1;
  const intentId = `intent-${intentSerial}`;
  db.seed('lg_checkout_intents', [{ id: intentId, amount_cents: 5199, service_fee_cents: 199, video_fee_cents: 0, payment_fee_cents: 0, ...intentOver }]);
  Object.assign(db.rows('payments').find((p) => p.id === g.payment_id), { checkout_intent_id: intentId, paid_at: over.created_at ?? now });
  return g;
}
const markDelivered = (g) => handleResendEmailEvent({ type: 'email.delivered', data: { email_id: g.recipient_email_message_id } });
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();

const res = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const partner = (role, refundPermission = role === 'owner') => ({ partnerId: IDS.partner, role, profileId: `${role}-1`, refundPermission });

beforeEach(() => { db.reset(); mollie.reset(); emails.length = 0; seedBusiness(); });

// ─── Status matrix ──────────────────────────────────────────────────────────

test('unused within the period: both actions available', async () => {
  const { actions } = await detail(giftSale());
  assert.deepEqual([actions.can_resend, actions.can_refund, actions.resend_unavailable, actions.refund_unavailable], [true, true, null, null]);
});

test('unused after the period: resend only, with the period reason', async () => {
  const { actions } = await detail(giftSale({ created_at: daysAgo(30), delivered_at: daysAgo(30) }));
  assert.deepEqual([actions.can_resend, actions.can_refund, actions.refund_unavailable], [true, false, 'period_expired']);
  await assert.rejects(refund(giftSale({ created_at: daysAgo(30) })), (e) => e.status === 409 && e.code === 'period_expired');
  assert.equal(mollie.createCalls.length, 0);
});

test('paid, not issued yet (scheduled): refund yes, resend no', async () => {
  const { actions } = await detail(giftSale({ status: 'scheduled', delivered_at: null, scheduled_at: new Date(Date.now() + 86400000).toISOString() }));
  assert.deepEqual([actions.can_resend, actions.resend_unavailable, actions.can_refund], [false, 'not_issued', true]);
});

test('payment pending: neither', async () => {
  const g = giftSale();
  db.rows('payments').find((p) => p.id === g.payment_id).status = 'open';
  const { actions } = await detail(g);
  assert.deepEqual([actions.resend_unavailable, actions.refund_unavailable], ['payment_pending', 'payment_pending']);
});

test('partially redeemed: resend available, standard refund blocked', async () => {
  const g = giftSale();
  await redeem(g, 1000);
  const { actions } = await detail(g);
  assert.deepEqual([actions.can_resend, actions.can_refund, actions.refund_unavailable], [true, false, 'partially_redeemed']);
});

test('fully redeemed: both blocked', async () => {
  const g = giftSale();
  await redeem(g, 5000);
  const { actions } = await detail(g);
  assert.deepEqual([actions.resend_unavailable, actions.refund_unavailable], ['redeemed', 'redeemed']);
});

test('expired, cancelled and refunded: both blocked, one shared reason', async () => {
  const cases = [
    [giftSale({ expires_at: daysAgo(1) }), 'expired'],
    [giftSale({ status: 'cancelled' }), 'cancelled'],
    [giftSale({ status: 'refunded', balance_cents: 0, refunded_amount_cents: 5000 }), 'refunded'],
  ];
  for (const [g, reason] of cases) {
    const { actions } = await detail(g);
    assert.deepEqual([actions.can_resend, actions.can_refund, actions.resend_unavailable, actions.refund_unavailable], [false, false, reason, reason], reason);
  }
});

test('delivery or opening alone does not change eligibility', async () => {
  const g = giftSale({ revealed_at: new Date().toISOString() });
  await markDelivered(g);
  const { actions } = await detail(g);
  assert.deepEqual([actions.can_resend, actions.can_refund], [true, true]);
});

// ─── Refund period ──────────────────────────────────────────────────────────

test('deadline: end of the 14th day in Amsterdam, weekends and holidays extend it, timezone and DST correct', () => {
  const cases = [
    ['2026-11-02T15:22:00Z', '2026-11-16T23:00:00.000Z'], // Monday -> Monday 16 Nov ends 24:00 CET
    ['2026-11-06T10:00:00Z', '2026-11-20T23:00:00.000Z'], // Friday -> Friday
    ['2026-11-07T10:00:00Z', '2026-11-23T23:00:00.000Z'], // Saturday -> Saturday 21 -> Monday 23
    ['2026-11-06T23:30:00Z', '2026-11-23T23:00:00.000Z'], // 00:30 Saturday in Amsterdam counts as Saturday
    ['2026-12-11T09:00:00Z', '2026-12-28T23:00:00.000Z'], // 25 Dec (holiday), 26, 27 -> Monday 28
    ['2026-03-20T09:00:00Z', '2026-04-07T22:00:00.000Z'], // Good Friday 3 Apr, weekend, Easter Monday -> Tuesday 7 Apr (CEST)
    ['2027-04-13T09:00:00Z', '2027-04-28T22:00:00.000Z'], // Koningsdag 27 Apr 2027 -> Wednesday 28
    ['2026-03-15T12:00:00Z', '2026-03-30T22:00:00.000Z'], // 29 Mar (Sunday, DST starts) -> Monday 30, end in CEST
  ];
  for (const [purchase, expected] of cases) assert.equal(refundDeadline(purchase).toISOString(), expected, purchase);
  assert.ok(dutchPublicHolidays(2026).has('2026-05-14'), 'Ascension 2026');
  assert.ok(dutchPublicHolidays(2026).has('2026-05-05'));
});

test('deadline transition: refundable one millisecond before, not at the deadline', () => {
  const instance = { status: 'delivered', type: 'value', balance_cents: 5000, is_gift: true, recipient_email: 'a@b', delivery_mode: 'now', price_paid_cents: 5000, payment: { status: 'paid', mollie_payment_id: 'tr', paid_at: '2026-11-02T15:22:00Z' } };
  const at = (iso) => evaluateSaleActions({ instance, voucherStatus: 'ACTIVE', viewer: OWNER, now: new Date(iso) });
  assert.equal(at('2026-11-16T22:59:59.999Z').can_refund, true);
  assert.equal(at('2026-11-16T23:00:00.000Z').refund_unavailable, 'period_expired');
  assert.equal(at('2026-11-16T23:00:00.000Z').can_resend, true);
});

// ─── Resend ─────────────────────────────────────────────────────────────────

test('resend: original recipient, original Gift untouched, no new Gift, transaction or charge, journey start + outcome', async () => {
  const g = giftSale();
  const before = structuredClone(row(g.id));
  const counts = ['gift_instances', 'payments', 'lg_checkout_intents', 'gift_refund_attempts'].map((t) => db.rows(t).length);
  const out = await resend(g);
  assert.equal(out.status, 'resent');
  assert.equal(sentEmails().length, 1);
  assert.equal(sentEmails()[0].args.to, 'liz@stub.invalid');
  assert.equal(sentEmails()[0].args.secureToken, g.secure_token);
  const after = row(g.id);
  for (const field of ['id', 'gift_id_public', 'gift_code', 'redemption_token', 'secure_token', 'buyer_email', 'recipient_email', 'recipient_name', 'balance_cents', 'value_cents',
    'expires_at', 'status', 'delivered_at', 'personal_message', 'card_template_id', 'video_message_url', 'price_paid_cents', 'payment_id']) {
    assert.deepEqual(after[field], before[field], field);
  }
  assert.deepEqual(['gift_instances', 'payments', 'lg_checkout_intents', 'gift_refund_attempts'].map((t) => db.rows(t).length), counts);
  assert.equal(mollie.createCalls.length, 0);
  const sale = await detail(g);
  assert.deepEqual(types(sale).filter((t) => t.startsWith('resen')), ['resend_started', 'resent']);
  assert.equal(types(sale).filter((t) => t === 'delivery_sent').length, 0, 'the resend send row is the resend outcome, not a second "Gift sent"');
  const started = auditOf(g.id, 'gift_resend_started')[0];
  assert.equal(started.actor_id, 'owner-1');
  assert.ok(started.metadata.resend_id);
  assert.ok(auditOf(g.id, 'gift_resent')[0].metadata.delivery_attempt_id);
});

test('resend failure is recorded and the Gift stays as it was', async () => {
  const g = giftSale();
  emails.failNext = 'sendLgGiftReceivedEmail';
  await assert.rejects(resend(g), (e) => e.code === 'resend_failed' && e.status === 502);
  assert.equal(row(g.id).status, 'delivered');
  assert.equal(row(g.id).recipient_email_message_id, 'msg-1', 'a failed resend keeps the last message id');
  const sale = await detail(g);
  assert.deepEqual(types(sale).filter((t) => t.startsWith('resen')), ['resend_started', 'resend_failed']);
});

test('missing delivery channel: self purchase, no email, self-shared link', async () => {
  const cases = [giftSale({ is_gift: false, recipient_email: null }), giftSale({ recipient_email: null }), giftSale({ delivery_mode: 'share', recipient_email: null })];
  for (const g of cases) {
    assert.equal((await detail(g)).actions.resend_unavailable, 'no_channel');
    await assert.rejects(resend(g), (e) => e.code === 'no_channel' && e.status === 409);
  }
  assert.equal(sentEmails().length, 0);
});

test('five-minute cooldown is enforced server-side, then opens again', async () => {
  const g = giftSale();
  const t0 = new Date();
  await resend(g, t0);
  await assert.rejects(resend(g, new Date(t0.getTime() + 60 * 1000)), (e) => e.code === 'cooldown' && e.status === 429);
  assert.equal((await detail(g)).actions.resend_unavailable, 'cooldown');
  assert.ok((await detail(g)).actions.resend_available_at);
  await resend(g, new Date(t0.getTime() + 6 * 60 * 1000));
  assert.equal(sentEmails().length, 2);
});

test('two resends at the same moment send once', async () => {
  const g = giftSale();
  const results = await Promise.allSettled([resend(g), resend(g), resend(g)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(sentEmails().length, 1);
  assert.equal(auditOf(g.id, 'gift_resend_started').length, 1);
});

test('the cooldown also holds without migration 246 (journey start events)', async () => {
  const g = giftSale();
  db.seed('audit_events', [{ entity_type: 'gift_instance', entity_id: g.id, action: 'gift_resend_started', metadata: { resend_id: 'r0' }, created_at: new Date().toISOString() }]);
  await assert.rejects(resend(g), (e) => e.code === 'cooldown');
});

// ─── Refund amount and Mollie ───────────────────────────────────────────────

test('Reveal not delivered: Gift value and Gift service refunded in full (€51.99), partial-capable Mollie amount', async () => {
  const g = giftSale();
  const sale = await detail(g);
  assert.deepEqual(
    [sale.actions.refund_quote.paid_cents, sale.actions.refund_quote.retained_gift_service_fee_cents, sale.actions.refund_quote.refund_cents, sale.actions.refund_quote.reveal_delivered],
    [5199, 0, 5199, false],
  );
  await refund(g, { expectedRefundCents: 5199 });
  assert.equal(mollie.createCalls[0].amount.value, '51.99');
  assert.equal(mollie.createCalls[0].paymentId, db.rows('payments').find((p) => p.id === g.payment_id).mollie_payment_id);
  assert.equal(row(g.id).refunded_amount_cents, 5000, 'only the Gift value counts against the business');
  assert.deepEqual([attempts(g.id)[0].amount_cents, attempts(g.id)[0].service_fee_cents, attempts(g.id)[0].retained_service_fee_cents], [5199, 199, 0]);
});

test('Reveal delivered (even unopened): Gift service retained automatically, €50.00 refunded', async () => {
  const g = giftSale();
  await markDelivered(g);
  const { actions } = await detail(g);
  assert.deepEqual([actions.refund_quote.retained_gift_service_fee_cents, actions.refund_quote.refund_cents, actions.refund_quote.reveal_delivered], [199, 5000, true]);
  await refund(g, { expectedRefundCents: 5000 });
  assert.equal(mollie.createCalls[0].amount.value, '50.00');
  const sale = await detail(g);
  const done = sale.timeline.at(-1);
  assert.deepEqual([done.type, done.amount_cents, done.retained_service_fee_cents], ['refunded', 5000, 199]);
  assert.equal(sale.timeline.at(-2).type, 'refund_pending');
});

test('an opened Gift counts as delivered; sending alone does not', async () => {
  assert.equal((await detail(giftSale({ revealed_at: new Date().toISOString() }))).actions.refund_quote.reveal_delivered, true);
  assert.equal((await detail(giftSale())).actions.refund_quote.reveal_delivered, false);
});

test('amounts come from the stored order, never a hardcoded fee (client answer 8: payment costs always returned, video only kept when delivered)', () => {
  const instance = { price_paid_cents: 7500, refunded_amount_cents: null, video_message_url: 'https://stub.invalid/v.mp4' };
  const intent = { amount_cents: 7500 + 199 + 99 + 13, service_fee_cents: 199, video_fee_cents: 99, payment_fee_cents: 13 };
  assert.deepEqual(computeRefundQuote(instance, intent, false), {
    paid_cents: 7811, gift_value_cents: 7500, gift_service_fee_cents: 199, service_fee_refund_cents: 199, retained_gift_service_fee_cents: 0,
    video_fee_cents: 99, video_fee_refund_cents: 99, retained_video_fee_cents: 0, payment_fee_cents: 13, payment_fee_refund_cents: 13,
    refund_cents: 7811, reveal_delivered: false, video_delivered: false,
  });
  assert.equal(computeRefundQuote(instance, intent, true).refund_cents, 7513, 'delivered with its video: service and video kept');
  assert.equal(computeRefundQuote(instance, { amount_cents: 7500, service_fee_cents: 0 }, false).refund_cents, 7500, 'an order without a Gift service fee keeps none');
});

test('the confirmation amount is checked again on the server', async () => {
  const g = giftSale();
  await markDelivered(g);
  await assert.rejects(refund(g, { expectedRefundCents: 5199 }), (e) => e.code === 'amount_changed' && e.status === 409 && e.quote.refund_cents === 5000);
  assert.equal(mollie.createCalls.length, 0);
});

test('successful refund invalidates the Gift and its QR/code; both actions then blocked', async () => {
  const g = giftSale();
  await refund(g);
  assert.equal(row(g.id).status, 'refunded');
  for (const credential of [g.gift_code, g.redemption_token]) {
    assert.equal((await redeemGiftInstance({ gift_id_public: credential, amount_cents: 100, locationId: IDS.location, device: 't' })).result, 'rejected');
    assert.equal((await getGiftInstanceForScan(credential)).live_eligibility, 'terminal');
  }
  const { actions } = await detail(g);
  assert.deepEqual([actions.resend_unavailable, actions.refund_unavailable], ['refunded', 'refunded']);
});

test('confirmed failed refund escalates to Admin (Gift stays blocked), Admin release restores eligibility', async () => {
  const g = giftSale();
  mollie.createImpl = async () => { throw refuse('insufficient balance'); };
  await assert.rejects(refund(g), (e) => e.code === 'payment_provider_error');
  let sale = await detail(g);
  assert.equal(row(g.id).refund_lock, 'failed');
  assert.deepEqual([sale.actions.resend_unavailable, sale.actions.refund_unavailable], ['refund_failed', 'refund_failed']);
  assert.deepEqual(types(sale).slice(-2), ['refund_pending', 'refund_failed']);
  await releaseRefundLock(g.id, { actorId: 'admin-1', reason: 'Koper ziet ervan af' });
  sale = await detail(g);
  assert.equal(sale.actions.can_refund, true);
});

test('unknown Mollie status (timeout) keeps redemption blocked; reconciliation settles it once', async () => {
  const g = giftSale();
  mollie.createImpl = async () => { throw new Error('socket hang up'); };
  const out = await refund(g);
  assert.equal(out.refund_lock, 'pending');
  assert.equal((await redeem(g, 100)).reason, 'refund_locked');
  assert.equal((await detail(g)).actions.refund_unavailable, 'refund_pending');
  const attemptId = attempts(g.id)[0].id;
  mollie.pageImpl = async () => [{ id: 're_late', status: 'refunded', metadata: { refundAttemptId: attemptId } }];
  row(g.id).refund_locked_at = daysAgo(1);
  attempts(g.id)[0].created_at = daysAgo(1);
  const sweep = await reconcileStaleRefunds();
  assert.equal(sweep.reconciled, 1);
  await reconcileRefund(g.id); // a late webhook changes nothing
  assert.equal(row(g.id).status, 'refunded');
  assert.equal(auditOf(g.id, 'refund_issued').length, 1);
});

test('a stale pending refund is reconciled when Sale Detail is opened', async () => {
  const g = giftSale();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  await refund(g);
  attempts(g.id)[0].created_at = daysAgo(1);
  mollie.getImpl = async () => ({ id: 're_1', status: 'refunded' });
  const sale = await detail(g);
  assert.equal(sale.refund.state, 'completed');
});

test('duplicate refund requests do not cause duplicate actions', async () => {
  const g = giftSale();
  const results = await Promise.allSettled([refund(g), refund(g), refund(g)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(mollie.createCalls.length, 1);
  assert.equal(attempts(g.id).length, 1);
});

test('concurrent redemption and refund cannot both succeed', async () => {
  for (let i = 0; i < 6; i += 1) {
    const g = giftSale();
    const [r, d] = await Promise.allSettled([refund(g), redeem(g, 1000)]);
    const refunded = r.status === 'fulfilled';
    const redeemed = d.status === 'fulfilled' && d.value.result === 'success';
    assert.ok(!(refunded && redeemed), `round ${i}`);
    assert.ok(refunded || redeemed, `round ${i}: neither`);
  }
});

test('financial records: refunded_amount_cents is the Gift value only, the payment is marked refunded, payout sees no fee deduction', async () => {
  const g = giftSale();
  await refund(g);
  assert.equal(row(g.id).refunded_amount_cents, 5000);
  assert.equal(db.rows('payments').find((p) => p.id === g.payment_id).status, 'refunded');
  const issued = auditOf(g.id, 'refund_issued')[0];
  assert.deepEqual([issued.metadata.service_fee_refunded_cents, issued.metadata.refunded_amount_total_cents], [199, 5000]);
});

// ─── Access and Admin ───────────────────────────────────────────────────────

test('unauthorised: staff and a manager without refund permission are refused, another business gets 404', async () => {
  const g = giftSale();
  const staffRefund = res();
  await refundGiftInstance({ params: { locationId: IDS.location, instanceId: g.id }, body: {}, partner: partner('staff') }, staffRefund, (e) => { throw e; });
  assert.equal(staffRefund.statusCode, 403);
  const managerRefund = res();
  await refundGiftInstance({ params: { locationId: IDS.location, instanceId: g.id }, body: {}, partner: partner('manager', false) }, managerRefund, (e) => { throw e; });
  assert.equal(managerRefund.statusCode, 403);
  const staffResend = res();
  await resendGift({ params: { locationId: IDS.location, instanceId: g.id }, body: {}, partner: partner('staff') }, staffResend, (e) => { throw e; });
  assert.deepEqual([staffResend.statusCode, staffResend.body.reason], [403, 'not_authorised']);
  const foreign = res();
  await resendGift({ params: { locationId: IDS.location, instanceId: g.id }, body: {}, partner: { ...partner('owner'), partnerId: 'partner-b' } }, foreign, (e) => { throw e; });
  assert.equal(foreign.statusCode, 404);
  assert.equal(sentEmails().length, 0);
  assert.equal(mollie.createCalls.length, 0);
  assert.equal((await detail(g, { role: 'staff' })).actions.refund_unavailable, 'not_authorised');
});

test('controller: a refund without a reason works, 202 while Mollie has not confirmed, refusals carry the reason code', async () => {
  const g = giftSale();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  const out = res();
  await refundGiftInstance({ params: { locationId: IDS.location, instanceId: g.id }, body: { expected_refund_cents: 5199 }, partner: partner('owner') }, out, (e) => { throw e; });
  assert.equal(out.statusCode, 202);
  const again = res();
  await refundGiftInstance({ params: { locationId: IDS.location, instanceId: g.id }, body: {}, partner: partner('owner') }, again, (e) => { throw e; });
  assert.deepEqual([again.statusCode, again.body.error], [409, 'refund_pending']);
});

test('Admin exceptions: Admin can refund outside the standard period, with the actor on record', async () => {
  const g = giftSale({ created_at: daysAgo(40) });
  await executeRefund(g.id, { actorId: 'admin-1', actorType: 'admin', reason: 'Uitzondering na contact met klant' });
  assert.equal(row(g.id).status, 'refunded');
  const locked = auditOf(g.id, 'refund_locked')[0];
  assert.deepEqual([locked.actor_type, locked.actor_id, locked.reason], ['admin', 'admin-1', 'Uitzondering na contact met klant']);
});

test('journey: every action and outcome in order, deduplicated, without technical details', async () => {
  const g = giftSale();
  await resend(g);
  await markDelivered(g);
  await markDelivered(g); // provider retry
  mollie.createImpl = async (args) => ({ id: 're_9', status: 'pending', metadata: args.metadata });
  await refund(g);
  mollie.getImpl = async () => ({ id: 're_9', status: 'refunded' });
  await reconcileRefund(g.id);
  await reconcileRefund(g.id); // provider update twice
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased', 'resend_started', 'resent', 'delivered', 'refund_pending', 'refunded']);
  const at = sale.timeline.map((e) => new Date(e.at).getTime());
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.doesNotMatch(JSON.stringify(sale.timeline), /re_9|resend_id|owner-1/);
  const issued = auditOf(g.id, 'refund_issued')[0];
  assert.equal(issued.metadata.mollie_refund_id, 're_9');
  assert.ok(issued.metadata.refund_attempt_id);
});
