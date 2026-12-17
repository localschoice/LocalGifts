/**
 * KNOWN_ISSUES #29: one lg_billing_invoices row per Mollie payment, and a repeated webhook changes nothing else either. The webhook lock
 * (webhook_events) normally stops a repeat before it gets here; these tests call past it on purpose, because the point is what happens when
 * it does not. Mollie is mocked. Run: node --test --experimental-test-module-mocks __tests__/lg.billingInvoice.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, mollie, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { recordInvoice } = await import('../services/lg.subscription.webhook.service.js');
const { handleLgSubscriptionWebhook } = await import('../controllers/lg.subscription.webhook.controller.js');
const { ensureMissingRenewals, mollieDate } = await import('../services/lg.subscriptionRenewal.service.js');

const SUB = 'sub-row-1';
const PERIOD_END = '2027-01-01T00:00:00.000Z';
const invoices = () => db.rows('lg_billing_invoices');
const subscription = () => db.rows('lg_subscriptions').find((s) => s.id === SUB);
const args = (over = {}) => ({ subscriptionId: SUB, partnerId: IDS.partner, amountCents: 9900, status: 'paid', molliePaymentId: 'tr_1', paid: true, ...over });
const recurring = (status, molliePaymentId = 'tr_1') => handleLgSubscriptionWebhook({ status, metadata: { kind: 'lg_subscription', subscriptionId: SUB }, molliePaymentId });
const first = (molliePaymentId = 'tr_first') => handleLgSubscriptionWebhook({ status: 'paid', molliePaymentId, metadata: { kind: 'lg_subscription', partnerId: IDS.partner, planType: 'day_one', priceCents: 9900, mollieCustomerId: 'cst_1' } });

beforeEach(() => {
  db.reset();
  mollie.reset();
  seedBusiness();
  db.seed('lg_subscriptions', [{ id: SUB, partner_id: IDS.partner, price_cents: 9900, status: 'active', current_period_end: PERIOD_END }]);
});

test('the same payment twice gives one row, and the second call reports it', async () => {
  assert.deepEqual(await recordInvoice(args()), { recorded: true });
  assert.deepEqual(await recordInvoice(args()), { recorded: false });
  assert.equal(invoices().length, 1);
});

test('two deliveries racing past the check: the unique index decides, one row, one reports recorded', async () => {
  const outcomes = await Promise.all([recordInvoice(args()), recordInvoice(args())]);
  assert.equal(invoices().length, 1);
  assert.deepEqual(outcomes.map((o) => o.recorded).sort(), [false, true]);
});

test('a database error that is not a duplicate is not swallowed', async () => {
  db.failNext.lg_billing_invoices = { insert: { code: '42501', message: 'denied' } };
  await assert.rejects(recordInvoice(args()), (e) => e.code === '42501');
});

test('invoices without a payment id are not deduplicated', async () => {
  await recordInvoice(args({ molliePaymentId: null }));
  await recordInvoice(args({ molliePaymentId: null }));
  assert.equal(invoices().length, 2);
});

test('different payments each get a row', async () => {
  await recordInvoice(args({ molliePaymentId: 'tr_1' }));
  await recordInvoice(args({ molliePaymentId: 'tr_2' }));
  assert.equal(invoices().length, 2);
});

test('a payment that really changes status updates its row instead of being dropped', async () => {
  await recordInvoice(args({ status: 'failed', paid: false }));
  assert.equal(invoices()[0].paid_at, null);
  assert.deepEqual(await recordInvoice(args({ status: 'paid', paid: true })), { recorded: true });
  assert.equal(invoices().length, 1);
  assert.equal(invoices()[0].status, 'paid');
  assert.ok(invoices()[0].paid_at);
});

test('recurring charge delivered twice: one invoice, the period extends once', async () => {
  await recurring('paid');
  const extended = subscription().current_period_end;
  assert.notEqual(extended, PERIOD_END);
  await recurring('paid');
  assert.equal(invoices().length, 1);
  assert.equal(subscription().current_period_end, extended);
});

test('failed recurring charge delivered twice: one invoice, one past-due audit event', async () => {
  await recurring('failed');
  await recurring('failed');
  assert.equal(invoices().length, 1);
  assert.equal(subscription().status, 'past_due');
  assert.equal(db.rows('audit_events').filter((a) => a.action === 'subscription_past_due').length, 1);
});

test('a charge that failed and then paid clears past due and extends the period', async () => {
  await recurring('failed');
  await recurring('paid');
  assert.equal(invoices().length, 1);
  assert.equal(invoices()[0].status, 'paid');
  assert.equal(subscription().status, 'active');
  assert.notEqual(subscription().current_period_end, PERIOD_END);
});

test('first payment delivered twice: one invoice, one Mollie subscription', async () => {
  db.rows('lg_subscriptions').length = 0;
  await first();
  await first();
  assert.equal(db.rows('lg_billing_invoices').length, 1);
  assert.equal(mollie.subscriptionCalls.length, 1);
});

test('a resubscribing partner keeps the old Mollie id on the row and still gets a new subscription', async () => {
  subscription().mollie_subscription_id = 'sub_old';
  await first('tr_resubscribe');
  assert.equal(mollie.subscriptionCalls.length, 1);
});

test('a repeat after the first run failed to create the renewal changes nothing; the cron creates it', async () => {
  db.rows('lg_subscriptions').length = 0;
  await first();
  const row = db.rows('lg_subscriptions')[0];
  row.mollie_subscription_id = null;
  const periodEnd = row.current_period_end;
  await first();
  assert.equal(mollie.subscriptionCalls.length, 1);
  assert.equal(db.rows('lg_billing_invoices').length, 1);
  assert.equal(row.current_period_end, periodEnd);
  row.updated_at = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const r = await ensureMissingRenewals();
  assert.equal(r.created, 1);
  assert.equal(mollie.subscriptionCalls.length, 2);
  assert.equal(mollie.subscriptionCalls[1].startDate, periodEnd.slice(0, 10));
});

test('the renewal of a live business starts one year after the payment (explicit startDate, never the same day)', async () => {
  db.rows('lg_subscriptions').length = 0;
  await first();
  const call = mollie.subscriptionCalls[0];
  const row = db.rows('lg_subscriptions')[0];
  assert.ok(call.startDate, 'startDate is always sent');
  assert.equal(call.startDate, mollieDate(row.current_period_end));
  const days = (new Date(call.startDate) - new Date(row.billing_start_date)) / 86400000;
  assert.ok(days >= 364 && days <= 367, `first renewal ~1 year later (${days} days)`);
});
