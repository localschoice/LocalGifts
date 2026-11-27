/**
 * Voucher Strategy 1.0, spec section 7: a refund locks redemption before Mollie is called, and a failed refund never reactivates.
 * Mollie is mocked throughout. Run: node --test --experimental-test-module-mocks __tests__/voucher.refund.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, mollie, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { executeRefund, retryRefund, releaseRefundLock, reconcileRefund, reconcileRefundForMolliePayment } = await import('../services/lg.refund.service.js');
const { redeemGiftInstance, getGiftInstanceForScan } = await import('../services/lg.scan.service.js');
const { getVoucherSource, buildVoucherPayload } = await import('../services/lg.voucher.service.js');
const { getAttentionFeed, getInstanceById } = await import('../services/admin.lg.service.js');

const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
const attempts = (id) => db.rows('gift_refund_attempts').filter((a) => a.gift_instance_id === id);
const actor = { actorId: 'admin-1', actorType: 'admin', reason: 'Customer asked' };
const redeem = (g, amount_cents = 100) => redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents, locationId: IDS.location, device: 'test' });
const audit = (action) => db.rows('audit_events').filter((a) => a.action === action);
const voucherStatus = async (id) => buildVoucherPayload(await getVoucherSource(id), { viewerIsHolder: true });
// Refund & Resend spec (26 Nov 2026): only an answer in which Mollie refuses (4xx) is a confirmed failure; a timeout stays pending.
const refuse = (message) => Object.assign(new Error(message), { statusCode: 422 });

beforeEach(() => { db.reset(); mollie.reset(); seedBusiness(); });

test('the lock is on before Mollie is called', async () => {
  const g = seedInstance();
  let lockDuringCall;
  mollie.createImpl = async (args) => { lockDuringCall = row(g.id).refund_lock; return { id: 're_1', status: 'refunded', metadata: args.metadata }; };
  await executeRefund(g.id, actor);
  assert.equal(lockDuringCall, 'pending');
});

test('a redemption during the Mollie call is rejected', async () => {
  const g = seedInstance();
  let duringCall;
  mollie.createImpl = async (args) => { duringCall = await redeem(g); return { id: 're_1', status: 'refunded', metadata: args.metadata }; };
  await executeRefund(g.id, actor);
  assert.deepEqual([duringCall.result, duringCall.reason], ['rejected', 'refund_locked']);
  assert.equal(row(g.id).status, 'refunded');
});

test('Mollie reports refunded straight away: completed, REFUNDED, old code and QR blocked', async () => {
  const g = seedInstance();
  const out = await executeRefund(g.id, actor);
  assert.equal(out.status, 'refunded');
  assert.equal(out.refund_lock, null);
  assert.equal(out.balance_cents, 0);
  assert.equal(out.refunded_amount_cents, 5000);
  assert.equal(attempts(g.id)[0].status, 'completed');
  assert.equal(db.rows('payments').find((p) => p.id === g.payment_id).status, 'refunded');
  assert.equal((await redeem(g)).reason, 'invalid_status');
  assert.equal((await getGiftInstanceForScan(g.redemption_token)).live_eligibility, 'terminal');
  assert.equal((await voucherStatus(g.id)).status, 'REFUNDED');
  assert.equal(audit('refund_locked').length, 1);
  assert.equal(audit('refund_issued').length, 1);
  assert.equal(mollie.createCalls[0].idempotencyKey, `lg-refund-${attempts(g.id)[0].id}`);
  assert.equal(mollie.createCalls[0].amount.value, '50.00');
});

test('Mollie accepts but has not paid out: pending, Gift stays locked, no money booked yet', async () => {
  const g = seedInstance();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  const out = await executeRefund(g.id, actor);
  assert.equal(out.refund_lock, 'pending');
  assert.equal(out.status, 'delivered');
  assert.equal(row(g.id).refunded_amount_cents, null);
  assert.equal(attempts(g.id)[0].status, 'pending');
  assert.equal(attempts(g.id)[0].mollie_refund_id, 're_1');
  assert.equal(db.rows('payments').find((p) => p.id === g.payment_id).status, 'paid');
  assert.equal((await redeem(g)).reason, 'refund_locked');
  const voucher = await voucherStatus(g.id);
  assert.equal(voucher.status, 'REFUND_PENDING');
  assert.equal(voucher.gift_code, null);
  assert.equal(voucher.qr_data_url, null);
  assert.equal(audit('refund_issued').length, 0);
});

test('webhook after a pending refund: finalizes once, however often it arrives', async () => {
  const g = seedInstance();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'queued', metadata: args.metadata });
  await executeRefund(g.id, actor);
  const mollieId = db.rows('payments').find((p) => p.id === g.payment_id).mollie_payment_id;
  mollie.getImpl = async () => ({ id: 're_1', status: 'processing' });
  await reconcileRefundForMolliePayment(mollieId);
  assert.equal(row(g.id).refund_lock, 'pending');
  mollie.getImpl = async () => ({ id: 're_1', status: 'refunded' });
  await Promise.all([reconcileRefundForMolliePayment(mollieId), reconcileRefundForMolliePayment(mollieId), reconcileRefundForMolliePayment(mollieId)]);
  await reconcileRefundForMolliePayment(mollieId);
  assert.equal(row(g.id).status, 'refunded');
  assert.equal(row(g.id).refunded_amount_cents, 5000);
  assert.equal(audit('refund_issued').length, 1);
  assert.equal(attempts(g.id)[0].status, 'completed');
});

test('webhook for a payment without an open refund does nothing', async () => {
  const g = seedInstance();
  await reconcileRefundForMolliePayment(db.rows('payments').find((p) => p.id === g.payment_id).mollie_payment_id);
  await reconcileRefundForMolliePayment('tr_unknown');
  assert.equal(mollie.getCalls.length, 0);
  assert.equal(row(g.id).status, 'delivered');
});

test('Mollie refuses: failed is distinct and visible, the Gift does not reactivate', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('insufficient balance'); };
  await assert.rejects(executeRefund(g.id, actor), (e) => e.code === 'payment_provider_error' && e.status === 500);
  assert.equal(row(g.id).refund_lock, 'failed');
  assert.equal(row(g.id).status, 'delivered');
  assert.equal(attempts(g.id)[0].status, 'failed');
  assert.match(attempts(g.id)[0].error_message, /insufficient balance/);
  assert.equal(audit('refund_failed').length, 1);
  assert.equal((await redeem(g)).reason, 'refund_locked');
  const voucher = await voucherStatus(g.id);
  assert.deepEqual([voucher.status, voucher.status_reason], ['BLOCKED', 'refund_failed']);
  const feed = await getAttentionFeed();
  assert.equal(feed.refund_locks.length, 1);
  assert.equal(feed.refund_locks[0].refund_lock, 'failed');
});

test('Mollie accepts, then reports failed: failed, locked, nothing booked', async () => {
  const g = seedInstance();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  await executeRefund(g.id, actor);
  mollie.getImpl = async () => ({ id: 're_1', status: 'failed' });
  await reconcileRefund(g.id);
  assert.equal(row(g.id).refund_lock, 'failed');
  assert.equal(row(g.id).refunded_amount_cents, null);
  assert.equal((await redeem(g)).reason, 'refund_locked');
});

test('a locked Gift cannot start a second refund', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('down'); };
  await assert.rejects(executeRefund(g.id, actor));
  await assert.rejects(executeRefund(g.id, actor), (e) => e.status === 409);
  assert.equal(attempts(g.id).length, 1);
});

test('two refunds started at once: one reaches Mollie', async () => {
  const g = seedInstance();
  const results = await Promise.allSettled([executeRefund(g.id, actor), executeRefund(g.id, actor)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(mollie.createCalls.length, 1);
  assert.equal(row(g.id).refunded_amount_cents, 5000);
});

test('refund racing a redemption: never both', async () => {
  for (let i = 0; i < 6; i += 1) {
    const g = seedInstance();
    const [refund, redemption] = await Promise.allSettled([executeRefund(g.id, actor), redeem(g, 1000)]);
    const refunded = refund.status === 'fulfilled';
    const redeemed = redemption.status === 'fulfilled' && redemption.value.result === 'success';
    assert.ok(!(refunded && redeemed), `round ${i}: refund and redemption both went through`);
    assert.ok(refunded || redeemed, `round ${i}: neither went through`);
  }
});

test('an unclear Mollie answer (timeout) is not a failure: pending, Gift blocked, and the refund Mollie did take is found back', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw new Error('timeout'); };
  const out = await executeRefund(g.id, actor);
  assert.equal(out.refund_lock, 'pending');
  assert.equal(attempts(g.id)[0].status, 'pending');
  assert.equal(audit('refund_failed').length, 0);
  assert.equal((await redeem(g)).reason, 'refund_locked');
  const attemptId = attempts(g.id)[0].id;
  mollie.pageImpl = async () => [{ id: 're_found', status: 'refunded', metadata: { refundAttemptId: attemptId } }];
  mollie.createCalls = [];
  await reconcileRefund(g.id);
  assert.equal(mollie.createCalls.length, 0);
  assert.equal(row(g.id).status, 'refunded');
  assert.equal(attempts(g.id)[0].mollie_refund_id, 're_found');
});

test('an unclear failure Mollie never saw: stale reconcile escalates to failed, and the retry reuses the same idempotency key', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw new Error('timeout'); };
  await executeRefund(g.id, actor);
  const firstKey = mollie.createCalls[0].idempotencyKey;
  attempts(g.id)[0].created_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await reconcileRefund(g.id);
  assert.equal(row(g.id).refund_lock, 'failed');
  mollie.createImpl = async (args) => ({ id: 're_2', status: 'refunded', metadata: args.metadata });
  await retryRefund(g.id, { actorId: 'admin-1' });
  assert.equal(mollie.createCalls[1].idempotencyKey, firstKey);
  assert.equal(row(g.id).status, 'refunded');
});

test('retry after Mollie reported a failure: a new key, so a really new refund', async () => {
  const g = seedInstance();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'failed', metadata: args.metadata });
  await executeRefund(g.id, actor);
  assert.equal(row(g.id).refund_lock, 'failed');
  mollie.createImpl = async (args) => ({ id: 're_2', status: 'refunded', metadata: args.metadata });
  await retryRefund(g.id, { actorId: 'admin-1' });
  assert.notEqual(mollie.createCalls[1].idempotencyKey, mollie.createCalls[0].idempotencyKey);
  assert.equal(row(g.id).status, 'refunded');
});

test('retry that fails again stays failed and locked', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('down'); };
  await assert.rejects(executeRefund(g.id, actor));
  await assert.rejects(retryRefund(g.id, { actorId: 'admin-1' }));
  assert.equal(row(g.id).refund_lock, 'failed');
  assert.equal(attempts(g.id)[0].status, 'failed');
});

test('only a failed refund can be retried or released', async () => {
  const g = seedInstance();
  mollie.createImpl = async (args) => ({ id: 're_1', status: 'pending', metadata: args.metadata });
  await executeRefund(g.id, actor);
  await assert.rejects(retryRefund(g.id, {}), (e) => e.status === 409);
  await assert.rejects(releaseRefundLock(g.id, { actorId: 'a', reason: 'x' }), (e) => e.status === 409);
  const clean = seedInstance();
  await assert.rejects(releaseRefundLock(clean.id, { actorId: 'a', reason: 'x' }), (e) => e.status === 409);
});

test('release: only explicitly, with a reason, audited; then the Gift works again', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('down'); };
  await assert.rejects(executeRefund(g.id, actor));
  await assert.rejects(releaseRefundLock(g.id, { actorId: 'admin-1', reason: '  ' }), (e) => e.code === 'reason_required');
  assert.equal(row(g.id).refund_lock, 'failed');
  await releaseRefundLock(g.id, { actorId: 'admin-1', reason: 'Refund withdrawn by customer' });
  assert.equal(row(g.id).refund_lock, null);
  assert.equal(attempts(g.id)[0].status, 'released');
  assert.equal(attempts(g.id)[0].resolution_reason, 'Refund withdrawn by customer');
  assert.equal(audit('refund_lock_released').length, 1);
  assert.equal(audit('refund_lock_released')[0].reason, 'Refund withdrawn by customer');
  assert.equal((await redeem(g)).result, 'success');
});

test('reconcile: a failed attempt that turns out refunded at Mollie completes', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('rejected'); };
  await assert.rejects(executeRefund(g.id, actor));
  const attemptId = attempts(g.id)[0].id;
  mollie.pageImpl = async () => [{ id: 're_late', status: 'refunded', metadata: { refundAttemptId: attemptId } }];
  await reconcileRefund(g.id);
  assert.equal(row(g.id).status, 'refunded');
});

test('reconcile: an orphaned attempt that never got the lock is closed, nothing is booked', async () => {
  const g = seedInstance();
  db.seed('gift_refund_attempts', [{ id: 'orphan', gift_instance_id: g.id, amount_cents: 5000, status: 'pending', created_at: new Date().toISOString() }]);
  await reconcileRefund(g.id);
  assert.equal(attempts(g.id)[0].status, 'released');
  assert.equal(row(g.id).refunded_amount_cents, null);
  assert.equal(row(g.id).status, 'delivered');
});

test('reconcile: a pending attempt Mollie has no record of turns failed only once it is stale, and stays locked', async () => {
  const g = seedInstance({ refund_lock: 'pending' });
  db.seed('gift_refund_attempts', [{ id: 'lost', gift_instance_id: g.id, amount_cents: 5000, status: 'pending', created_at: new Date().toISOString() }]);
  await reconcileRefund(g.id);
  assert.equal(row(g.id).refund_lock, 'pending');
  attempts(g.id)[0].created_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await reconcileRefund(g.id);
  assert.equal(row(g.id).refund_lock, 'failed');
  assert.equal(attempts(g.id)[0].status, 'failed');
});

test('partial refund of a Value Gift: money only, then the Gift is usable again', async () => {
  const g = seedInstance();
  const out = await executeRefund(g.id, { ...actor, amountCents: 1000 });
  assert.equal(out.status, 'delivered');
  assert.equal(out.balance_cents, 5000);
  assert.equal(out.refunded_amount_cents, 1000);
  assert.equal(out.refund_lock, null);
  assert.equal(attempts(g.id)[0].status, 'completed');
  assert.equal((await redeem(g)).result, 'success');
});

test('a partial refund then the rest: REFUNDED once the total reaches the price paid', async () => {
  const g = seedInstance();
  await executeRefund(g.id, { ...actor, amountCents: 1000 });
  const out = await executeRefund(g.id, actor);
  assert.equal(out.status, 'refunded');
  assert.equal(out.refunded_amount_cents, 5000);
  assert.equal(attempts(g.id).length, 2);
});

test('existing eligibility rules still hold', async () => {
  const redeemed = seedInstance({ status: 'partially_redeemed', balance_cents: 2000 });
  await assert.rejects(executeRefund(redeemed.id, actor), (e) => e.status === 409);
  const offer = seedInstance({ type: 'offer' });
  await assert.rejects(executeRefund(offer.id, { ...actor, amountCents: 1000 }), (e) => e.code === 'invalid_amount');
  assert.equal(mollie.createCalls.length, 0);
  assert.equal(attempts(redeemed.id).length, 0);
});

test('the Admin detail shows the refund state and history, but not the private code or QR token', async () => {
  const g = seedInstance();
  mollie.createImpl = async () => { throw refuse('down'); };
  await assert.rejects(executeRefund(g.id, actor));
  const detail = await getInstanceById(g.id);
  assert.equal(detail.refund_lock, 'failed');
  assert.equal(detail.refund_attempts[0].status, 'failed');
  assert.equal(detail.gift_code, undefined);
  assert.equal(detail.redemption_token, undefined);
});
