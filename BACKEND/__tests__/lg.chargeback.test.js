/**
 * Chargebacks on a Gift payment (services/lg.chargeback.service.js, migration 211).
 * Run: node --test --experimental-test-module-mocks __tests__/lg.chargeback.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, mollie, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { syncChargebackForMolliePayment, chargedBackCents } = await import('../services/lg.chargeback.service.js');
const { redeemGiftInstance } = await import('../services/lg.scan.service.js');
const { checkRefundEligibility } = await import('../services/lg.refund.service.js');
const { resolveVoucherStatus } = await import('../constants/voucher.js');
const { mollieWebhook } = await import('../controllers/webhook.controller.js');
const mollieClient = (await import('../lib/mollie.js')).default;

const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
const audits = (action) => db.rows('audit_events').filter((e) => e.action === action);
const molliePayment = (g, chargedBack) => ({
  id: db.rows('payments').find((p) => p.gift_instance_id === g.id).mollie_payment_id,
  status: 'paid',
  metadata: { product: 'lg_gift' },
  ...(chargedBack ? { amountChargedBack: { value: chargedBack, currency: 'EUR' } } : {}),
});
const redeem = (g, amount) => redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents: amount, locationId: IDS.location, device: 'test' });

beforeEach(() => { db.reset(); mollie.reset(); seedBusiness(); });

test('amount parsing: Mollie strings to cents, absent or zero is no chargeback', () => {
  assert.equal(chargedBackCents({ amountChargedBack: { value: '50.00' } }), 5000);
  assert.equal(chargedBackCents({ amountChargedBack: { value: '12.34' } }), 1234);
  assert.equal(chargedBackCents({ amountChargedBack: { value: '0.00' } }), 0);
  assert.equal(chargedBackCents({}), 0);
});

test('a chargeback puts the Gift on hold: no redemption, no refund, shown as blocked', async () => {
  const g = seedInstance();
  assert.equal(await syncChargebackForMolliePayment(molliePayment(g, '50.00')), 'locked');
  assert.equal(row(g.id).refund_lock, 'chargeback');

  const r = await redeem(g, 1000);
  assert.deepEqual([r.result, r.reason], ['rejected', 'refund_locked']);
  assert.equal(row(g.id).balance_cents, 5000);

  const refund = await checkRefundEligibility(row(g.id));
  assert.equal(refund.eligible, false);

  assert.deepEqual(resolveVoucherStatus(row(g.id)), { status: 'BLOCKED', reason: 'chargeback' });
  assert.equal(audits('gift_chargeback').length, 1);
  assert.equal(audits('gift_chargeback')[0].metadata.charged_back_cents, 5000);
});

test('repeated webhook calls for the same chargeback change nothing and audit once', async () => {
  const g = seedInstance();
  await syncChargebackForMolliePayment(molliePayment(g, '50.00'));
  assert.equal(await syncChargebackForMolliePayment(molliePayment(g, '50.00')), 'already_locked');
  assert.equal(audits('gift_chargeback').length, 1);
});

test('Mollie reverses the chargeback: the hold is lifted and the Gift works again', async () => {
  const g = seedInstance();
  await syncChargebackForMolliePayment(molliePayment(g, '50.00'));
  assert.equal(await syncChargebackForMolliePayment(molliePayment(g, null)), 'released');
  assert.equal(row(g.id).refund_lock, null);
  assert.equal(audits('gift_chargeback_reversed').length, 1);
  assert.equal((await redeem(g, 1000)).result, 'success');
});

test('no chargeback and no hold: nothing happens', async () => {
  const g = seedInstance();
  assert.equal(await syncChargebackForMolliePayment(molliePayment(g, null)), 'none');
  assert.equal(row(g.id).refund_lock, null);
  assert.equal(db.rows('audit_events').length, 0);
});

test('a refund lock is never taken over or released by the chargeback logic', async () => {
  const pending = seedInstance({ refund_lock: 'pending' });
  assert.equal(await syncChargebackForMolliePayment(molliePayment(pending, '50.00')), 'other_lock');
  assert.equal(row(pending.id).refund_lock, 'pending');
  const failed = seedInstance({ refund_lock: 'failed' });
  assert.equal(await syncChargebackForMolliePayment(molliePayment(failed, null)), 'none');
  assert.equal(row(failed.id).refund_lock, 'failed');
});

test('a partly used Gift is held too; the redeemed part stays on record for Admin', async () => {
  const g = seedInstance();
  await redeem(g, 1800);
  await syncChargebackForMolliePayment(molliePayment(g, '50.00'));
  assert.equal(row(g.id).refund_lock, 'chargeback');
  assert.equal(audits('gift_chargeback')[0].metadata.balance_cents, 3200);
});

test('webhook: a chargeback call (status still "paid") reaches the hold, even when "paid" was processed before', async () => {
  const g = seedInstance();
  const p = molliePayment(g, '50.00');
  mollieClient.payments.get = async () => p;
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, send() { return this; }, json() { return this; } };
  await mollieWebhook({ body: { id: p.id } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(row(g.id).refund_lock, 'chargeback');
  delete mollieClient.payments.get;
});
