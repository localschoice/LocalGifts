/**
 * W02 Business Gift journey: the merchant's Gift detail shows recorded events only, keeps delivery, redemption and refund apart, and hands the
 * business nothing that belongs to the recipient. Mollie and email are mocked; nothing here can reach a network.
 * Run: node --test --experimental-test-module-mocks __tests__/w02.saleJourney.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, emails, mollie, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { getSaleDetailForLocation, listSalesForLocation } = await import('../services/business.lg.sales.service.js');
const { getSaleDetail } = await import('../controllers/business.lg.sales.controller.js');
const { refundGiftInstance } = await import('../controllers/business.lg.refund.controller.js');
const { redeemGiftInstance, getGiftInstanceForScan } = await import('../services/lg.scan.service.js');
const { executeRefund, reconcileRefund, releaseRefundLock } = await import('../services/lg.refund.service.js');
const { correctDelivery } = await import('../services/lg.delivery.service.js');
const { handleResendEmailEvent } = await import('../services/resendWebhook.service.js');

const OWNER = { role: 'owner', refundPermission: true };
const STAFF = { role: 'staff', refundPermission: false };
const actor = { actorId: 'owner-1', actorType: 'business_owner', reason: 'Op verzoek van koper' };
const redeem = (g, amount_cents) => redeemGiftInstance({ gift_id_public: g.gift_code ?? g.gift_id_public, amount_cents, locationId: IDS.location, device: 'test' });
const detail = (g, viewer = OWNER) => getSaleDetailForLocation(g.id, IDS.location, viewer);
const types = (sale) => sale.timeline.map((e) => e.type);
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
// Refund & Resend spec (26 Nov 2026): only an answer in which Mollie refuses (4xx) is a confirmed failure.
const refuse = (message) => Object.assign(new Error(message), { statusCode: 422 });
const flags = (a) => ({ can_resend: a.can_resend, can_refund: a.can_refund, resend_unavailable: a.resend_unavailable, refund_unavailable: a.refund_unavailable });
const recent = () => ({ created_at: new Date().toISOString(), delivered_at: new Date().toISOString() });
const seedPaid = (g, paid_at) => { db.rows('payments').find((p) => p.id === g.payment_id).paid_at = paid_at; return g; };

beforeEach(() => { db.reset(); mollie.reset(); emails.length = 0; seedBusiness(); });

const giftGiven = (over = {}) => seedInstance({
  is_gift: true, created_at: '2026-11-02T15:22:00Z', delivered_at: '2026-11-02T15:22:00Z', recipient_name: 'Ty', recipient_email: 'ty@stub.invalid', recipient_phone: '+31600000000',
  personal_message: 'Geheim bericht aan Ty', buyer_name: 'Liza', value_cents: 10000, balance_cents: 10000, price_paid_cents: 10000, voucher_theme: 'ivory', delivery_mode: 'now', ...over,
});

test('a Gift with no delivery or opening record shows its purchase and nothing else', async () => {
  const g = giftGiven({ delivered_at: '2026-11-02T15:22:10Z' });
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased']);
  assert.equal(sale.delivery_status, 'sent', 'old Gift, nothing confirmed: not "delivered" and not "opened"');
  assert.equal(sale.refund, null);
  assert.equal(sale.redemption_status, 'not_redeemed');
});

test('paid_at is the purchase moment when it is recorded', async () => {
  const g = seedPaid(giftGiven(), '2026-11-02T15:21:30Z');
  assert.equal((await detail(g)).timeline[0].at, '2026-11-02T15:21:30Z');
});

test('a scheduled Gift is issued separately; accepted by the provider is "sent", not "delivered"', async () => {
  const g = giftGiven({ delivery_mode: 'scheduled', scheduled_at: '2026-12-05T08:00:00Z', delivered_at: '2026-12-05T08:00:02Z', recipient_email_message_id: 'msg-1' });
  db.seed('gift_delivery_attempts', [{ id: 'a1', gift_instance_id: g.id, status: 'sent', created_at: '2026-12-05T08:00:03Z' }]);
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased', 'issued', 'delivery_sent']);
  assert.equal(sale.delivery_status, 'accepted_by_email_provider');
});

test('Resend email.delivered becomes the Gift delivered event, once, and an opened email is not an opened Gift', async () => {
  const g = giftGiven({ recipient_email_message_id: 'msg-1' });
  const event = { type: 'email.delivered', data: { email_id: 'msg-1' } };
  assert.equal((await handleResendEmailEvent(event)).handled, true);
  await handleResendEmailEvent(event); // Resend retries
  await handleResendEmailEvent({ type: 'email.opened', data: { email_id: 'msg-1' } });
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased', 'delivery_sent', 'delivered']);
  assert.equal(sale.delivery_status, 'delivered');
  assert.equal(row(g.id).status, 'delivered', 'the Gift itself is not touched');
});

test('a bounce is a delivery failure with its own moment, and the raw provider text stays out', async () => {
  const g = giftGiven({ recipient_email_message_id: 'msg-1' });
  await handleResendEmailEvent({ type: 'email.bounced', data: { email_id: 'msg-1' } });
  assert.equal(row(g.id).status, 'delivery_failed');
  const sale = await detail(g);
  assert.ok(types(sale).includes('delivery_failed'));
  assert.ok(sale.timeline.find((e) => e.type === 'delivery_failed').at);
  assert.equal(sale.delivery_status, 'delivery_failed');
  assert.equal('delivery_last_error' in sale, false);
  assert.doesNotMatch(JSON.stringify(sale), /Resend|bounced|msg-1/);
});

test('delivery_failed with no recorded moment still shows, without a made-up time', async () => {
  const g = giftGiven({ status: 'delivery_failed', delivered_at: null });
  const sale = await detail(g);
  assert.deepEqual(sale.timeline.map((e) => [e.type, e.at === null]), [['purchased', false], ['delivery_failed', true]]);
});

test('opening comes from revealed_at only', async () => {
  const g = giftGiven({ revealed_at: '2026-11-03T09:00:00Z' });
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased', 'opened']);
  assert.equal(sale.timeline[1].at, '2026-11-03T09:00:00Z');
  assert.equal(sale.delivery_status, 'gift_opened');
});

test('partial redemptions carry the real amounts; the last one is the full redemption; rejected attempts do not appear', async () => {
  const g = giftGiven();
  await redeem(g, 2500);
  await redeem(g, 20000); // over balance: rejected
  await redeem(g, 7500);
  const sale = await detail(g);
  const used = sale.timeline.filter((e) => e.type.includes('redeemed'));
  assert.deepEqual(used.map((e) => [e.type, e.amount_cents, e.balance_after_cents]), [['partially_redeemed', 2500, 7500], ['redeemed', 7500, 0]]);
  assert.equal(sale.balance_cents, 0);
  assert.equal(sale.redemption_status, 'redeemed');
});

test('€100 Gift with €7 left: balance equals the value minus the successful ledger rows, and the card stays €100 ivory', async () => {
  const g = giftGiven();
  await redeem(g, 9300);
  const sale = await detail(g);
  const spent = db.rows('gift_redemptions').filter((r) => r.result === 'success').reduce((n, r) => n + r.amount_cents, 0);
  assert.equal(sale.balance_cents, 10000 - spent);
  assert.equal(sale.balance_cents, 700);
  assert.equal(sale.value_cents, 10000);
  assert.equal(sale.redemption_status, 'partially_redeemed');
  assert.deepEqual([sale.voucher.theme, sale.voucher.original_cents, sale.voucher.remaining_cents, sale.voucher.status], ['ivory', 10000, 700, 'PARTIALLY_REDEEMED']);
  assert.deepEqual(flags(sale.actions), { can_resend: true, can_refund: false, resend_unavailable: null, refund_unavailable: 'partially_redeemed' });
});

test('an Offer shows no amount and no balance', async () => {
  const g = seedInstance({ type: 'offer', created_at: '2026-11-02T15:22:00Z' });
  await redeem(g);
  const sale = await detail(g);
  const used = sale.timeline.find((e) => e.type === 'redeemed');
  assert.ok(used);
  assert.equal('amount_cents' in used, false);
  assert.equal('balance_cents' in sale, false);
  assert.equal('value_cents' in sale, false);
});

test('confirmed refund: actual amount, moment and reason, then every route is closed', async () => {
  const g = giftGiven();
  await executeRefund(g.id, actor);
  const sale = await detail(g);
  const attempt = db.rows('gift_refund_attempts')[0];
  assert.equal(attempt.status, 'completed');
  assert.deepEqual(sale.refund, { state: 'completed', amount_cents: 10000, at: attempt.resolved_at, reason: 'Op verzoek van koper', provider_confirmed: true });
  assert.equal(sale.timeline.at(-1).type, 'refunded');
  assert.equal(sale.timeline.at(-1).amount_cents, 10000);
  assert.equal(sale.balance_cents, 0);
  assert.equal(sale.voucher.status, 'REFUNDED');
  assert.deepEqual(flags(sale.actions), { can_resend: false, can_refund: false, resend_unavailable: 'refunded', refund_unavailable: 'refunded' });

  for (const credential of [g.gift_code, g.redemption_token]) {
    const out = await redeemGiftInstance({ gift_id_public: credential, amount_cents: 100, locationId: IDS.location, device: 'test' });
    assert.equal(out.result, 'rejected');
    assert.equal((await getGiftInstanceForScan(credential)).status, 'refunded');
  }
  assert.equal(row(g.id).balance_cents, 0);
});

test('accepted by Mollie is pending: never shown as refunded until Mollie says so', async () => {
  const g = giftGiven();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  await executeRefund(g.id, actor);
  let sale = await detail(g);
  assert.equal(sale.refund.state, 'pending');
  assert.equal(sale.refund.provider_confirmed, false);
  assert.equal(types(sale).includes('refunded'), false);
  assert.ok(types(sale).includes('refund_pending'));
  assert.equal(sale.voucher.status, 'REFUND_PENDING');
  assert.equal(sale.status, 'delivered');
  assert.deepEqual(flags(sale.actions), { can_resend: false, can_refund: false, resend_unavailable: 'refund_pending', refund_unavailable: 'refund_pending' });
  assert.equal((await redeem(g, 100)).reason, 'refund_locked');

  mollie.getImpl = async () => ({ id: 're_1', status: 'refunded' });
  await reconcileRefund(g.id);
  sale = await detail(g);
  assert.equal(sale.refund.state, 'completed');
  // Refund & Resend spec: the start stays in the journey, followed by the outcome.
  assert.deepEqual(types(sale).slice(-2), ['refund_pending', 'refunded']);
});

test('failed refund: shown as failed with its own moment, Gift blocked, no provider text', async () => {
  const g = giftGiven();
  mollie.createImpl = async () => { throw refuse('Mollie API exploded with secret detail'); };
  await assert.rejects(executeRefund(g.id, actor));
  const sale = await detail(g);
  assert.equal(sale.refund.state, 'failed');
  assert.ok(types(sale).includes('refund_failed'));
  assert.equal(types(sale).includes('refunded'), false);
  assert.equal(sale.voucher.status, 'BLOCKED');
  assert.equal(sale.voucher.status_reason, 'refund_failed');
  assert.doesNotMatch(JSON.stringify(sale), /exploded/);
  assert.equal((await redeem(g, 100)).reason, 'refund_locked');
});

test('a released failed refund stays in the history and the Gift works again', async () => {
  const g = giftGiven(recent());
  mollie.createImpl = async () => { throw refuse('nope'); };
  await assert.rejects(executeRefund(g.id, actor));
  await releaseRefundLock(g.id, { actorId: 'admin-1', reason: 'Koper ziet ervan af' });
  const sale = await detail(g);
  assert.deepEqual(types(sale).slice(-3), ['refund_pending', 'refund_failed', 'refund_cancelled']);
  assert.equal(sale.refund, null);
  assert.equal(sale.actions.can_refund, true);
});

test('a partial money refund is its own event and leaves the Gift usable', async () => {
  const g = giftGiven();
  await executeRefund(g.id, { ...actor, amountCents: 1500 });
  const sale = await detail(g);
  assert.equal(sale.refund.state, 'partial');
  assert.equal(sale.refund.amount_cents, 1500);
  assert.equal(sale.timeline.at(-1).type, 'partially_refunded');
  assert.equal(sale.balance_cents, 10000);
  assert.equal(sale.voucher.status, 'ACTIVE');
});

test('refunded before attempts existed: shown from the recorded date, marked as not provider-confirmed, reason from the audit trail', async () => {
  const g = giftGiven({ created_at: '2026-09-28T10:00:00Z', delivered_at: '2026-09-28T10:00:00Z', status: 'refunded', balance_cents: 0, refunded_amount_cents: 10000, refunded_at: '2026-09-28T13:47:22Z' });
  db.seed('audit_events', [{ entity_type: 'gift_instance', entity_id: g.id, action: 'refund_issued', reason: 'Dubbel besteld', created_at: '2026-09-28T13:47:23Z' }]);
  const sale = await detail(g);
  assert.deepEqual(sale.refund, { state: 'completed', amount_cents: 10000, at: '2026-09-28T13:47:22Z', reason: 'Dubbel besteld', provider_confirmed: false });
  assert.deepEqual(sale.timeline.at(-1), { key: 'refund-legacy', type: 'refunded', at: '2026-09-28T13:47:22Z', amount_cents: 10000, provider_confirmed: false });
});

test('a refund without a recorded reason stays without one', async () => {
  const g = giftGiven();
  await executeRefund(g.id, { actorId: 'admin-1', actorType: 'admin' });
  assert.equal((await detail(g)).refund.reason, null);
});

test('an expired Gift has an expiry event only once it really expired', async () => {
  const live = giftGiven();
  assert.equal(types(await detail(live)).includes('expired'), false);
  const past = giftGiven({ expires_at: '2026-11-03T00:00:00Z', status: 'delivered' });
  const sale = await detail(past);
  assert.equal(sale.timeline.at(-1).type, 'expired');
  assert.equal(sale.timeline.at(-1).at, '2026-11-03T00:00:00Z');
  assert.equal(sale.actions.can_resend, false);
});

test('timeline is chronological whatever order the records come in', async () => {
  const g = giftGiven({ revealed_at: '2026-11-02T15:30:00Z', recipient_email_message_id: 'm' });
  db.seed('gift_delivery_attempts', [{ id: 'a2', gift_instance_id: g.id, status: 'sent', created_at: '2026-11-02T15:25:00Z' }, { id: 'a1', gift_instance_id: g.id, status: 'failed', created_at: '2026-11-02T15:23:00Z' }]);
  const sale = await detail(g);
  assert.deepEqual(types(sale), ['purchased', 'delivery_failed', 'delivery_sent', 'opened']);
  const at = sale.timeline.map((e) => new Date(e.at).getTime());
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('the business never receives the message, phone, code, QR token or provider ids', async () => {
  const g = giftGiven();
  const json = JSON.stringify(await detail(g));
  for (const secret of ['Geheim bericht aan Ty', '+31600000000', g.gift_code, g.redemption_token, 'tr_']) assert.equal(json.includes(secret), false, secret);
  const sale = await detail(g);
  assert.equal(sale.voucher.gift_code, null);
  assert.equal(sale.voucher.qr_data_url, null);
  assert.equal(sale.gift_id, g.gift_id_public, 'a new Gift-ID is not a credential');
});

test('an older Gift, whose public id is its code, does not get that id in detail or list', async () => {
  const g = giftGiven({ gift_code: null, redemption_token: null });
  const sale = await detail(g);
  assert.equal(sale.gift_id, null);
  assert.equal(JSON.stringify(sale).includes(g.gift_id_public), false);
});

test('the sales list does not hand over an older Gift\'s id or any code', async () => {
  const old = giftGiven({ gift_code: null, redemption_token: null });
  const fresh = giftGiven();
  const { sales } = await listSalesForLocation(IDS.location, {});
  const byId = Object.fromEntries(sales.map((s) => [s.id, s]));
  assert.equal(byId[old.id].gift_id_public, null);
  assert.equal(byId[fresh.id].gift_id_public, fresh.gift_id_public);
  assert.equal(JSON.stringify(sales).includes(fresh.gift_code), false);
});

test('Sales list: an open refund shows on its row, from the same summary as Sale Detail (#57)', async () => {
  const pending = giftGiven();
  const failed = giftGiven();
  const plain = giftGiven();
  mollie.createImpl = async (args) => ({ id: 're_open', status: 'pending', metadata: args.metadata });
  await executeRefund(pending.id, actor);
  mollie.createImpl = async () => { throw refuse('provider down'); };
  await executeRefund(failed.id, actor).catch(() => {});

  const { sales } = await listSalesForLocation(IDS.location, {});
  const byId = Object.fromEntries(sales.map((s) => [s.id, s]));
  assert.deepEqual(byId[pending.id].refund, { state: 'pending', amount_cents: 10000 });
  assert.deepEqual(byId[failed.id].refund, { state: 'failed', amount_cents: 10000 });
  assert.equal(byId[plain.id].refund, null);
  assert.equal((await detail(pending)).refund.state, byId[pending.id].refund.state);
  assert.equal((await detail(failed)).refund.state, byId[failed.id].refund.state);
  assert.equal(byId[pending.id].status, 'delivered', 'the delivery status stays as it was');
});

test('Sales list: the refund reason and the raw lock stay off the row, and a settled refund is no longer open', async () => {
  const g = giftGiven();
  mollie.createImpl = async (args) => ({ id: 're_open', status: 'pending', metadata: args.metadata });
  await executeRefund(g.id, actor);
  let [sale] = (await listSalesForLocation(IDS.location, {})).sales;
  assert.equal('refund_lock' in sale, false);
  assert.equal(JSON.stringify(sale).includes(actor.reason), false);

  mollie.getImpl = async () => ({ id: 're_open', status: 'refunded' });
  await reconcileRefund(g.id, { actorId: 'admin-1', actorType: 'admin' });
  [sale] = (await listSalesForLocation(IDS.location, {})).sales;
  assert.equal(sale.refund, null);
  assert.equal(sale.status, 'refunded');
});

test('Sales list: a page without an open refund reads no refund attempts at all', async () => {
  giftGiven();
  db.failNext.gift_refund_attempts = { select: { code: 'XX000', message: 'must not be read' } };
  const { sales } = await listSalesForLocation(IDS.location, {});
  assert.equal(sales[0].refund, null);
});

test('staff can read the journey but gets no recipient email and no actions', async () => {
  const g = giftGiven(recent());
  const sale = await detail(g, STAFF);
  assert.equal('recipient_email' in sale, false);
  assert.equal(sale.recipient_name, 'Ty');
  assert.deepEqual(flags(sale.actions), { can_resend: false, can_refund: false, resend_unavailable: 'not_authorised', refund_unavailable: 'not_authorised' });
  const manager = await detail(g, { role: 'manager', refundPermission: false });
  assert.deepEqual(flags(manager.actions), { can_resend: true, can_refund: false, resend_unavailable: null, refund_unavailable: 'not_authorised' });
  assert.equal((await detail(g, { role: 'manager', refundPermission: true })).actions.can_refund, true);
});

test('a self-purchase has no resend', async () => {
  const g = seedInstance({ is_gift: false, created_at: '2026-11-02T15:22:00Z', delivered_at: '2026-11-02T15:22:00Z' });
  const sale = await detail(g);
  assert.equal(sale.actions.can_resend, false);
  assert.equal(sale.delivery_status, null);
});

const res = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

test('tenant: another business gets 404 for the same Gift, and its own location does not reach it', async () => {
  const g = giftGiven(recent());
  const foreign = res();
  await getSaleDetail({ params: { locationId: IDS.location, instanceId: g.id }, partner: { partnerId: 'partner-b', role: 'owner' } }, foreign, (e) => { throw e; });
  assert.equal(foreign.statusCode, 404);
  const ownLocation = res();
  await getSaleDetail({ params: { locationId: IDS.foreignLocation, instanceId: g.id }, partner: { partnerId: 'partner-b', role: 'owner' } }, ownLocation, (e) => { throw e; });
  assert.equal(ownLocation.statusCode, 404);
  const owner = res();
  await getSaleDetail({ params: { locationId: IDS.location, instanceId: g.id }, partner: { partnerId: IDS.partner, role: 'owner', refundPermission: true } }, owner, (e) => { throw e; });
  assert.equal(owner.statusCode, 200);
  assert.equal(owner.body.actions.can_refund, true);
});

test('a refund error reaches the interface as a code, not as English text in `error`', async () => {
  const g = giftGiven();
  await redeem(g, 100);
  const out = res();
  await refundGiftInstance({ params: { locationId: IDS.location, instanceId: g.id }, body: { reason: 'x' }, partner: { partnerId: IDS.partner, role: 'owner', profileId: 'p', refundPermission: true } }, out, (e) => { throw e; });
  assert.equal(out.statusCode, 409);
  assert.equal(out.body.error, 'partially_redeemed');
});

test('resend is refused while a refund is open, and nothing is sent', async () => {
  const g = giftGiven();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  await executeRefund(g.id, actor);
  await assert.rejects(correctDelivery(g.id, { actorId: 'x', actorType: 'business_owner' }), (e) => e.code === 'refund_locked' && e.status === 409);
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftReceivedEmail').length, 0);
});
