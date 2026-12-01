/**
 * #11 Business Redemption Confirmation (1 Dec 2026): repeated taps, retries and concurrent confirmations never deduct twice, while a
 * valid following partial redemption still works. Runs the real business route chain: requireIdempotencyKey -> redeemGift controller.
 * Run: node --test --experimental-test-module-mocks __tests__/redeem.duplicateProtection.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { requireIdempotencyKey } = await import('../middleware/requireIdempotencyKey.js');
const { IDEMPOTENT_COMMAND } = await import('../constants/idempotency.js');
const { redeemGift } = await import('../controllers/business.lg.scan.controller.js');

const gate = requireIdempotencyKey(IDEMPOTENT_COMMAND.REDEEM_GIFT);
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);
const successes = (id) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === id && r.result === 'success');
const rejections = (id) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === id && r.result === 'rejected');

function fakeRes() {
  return { statusCode: 200, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
}

/** One confirm request through the real middleware + controller. Resolves with { status, body, error }. */
async function confirm({ credential, amount, expected, key }) {
  const req = {
    params: { locationId: IDS.location },
    body: { gift_id_public: credential, ...(amount !== undefined ? { amount_cents: amount } : {}), ...(expected !== undefined ? { expected_balance_cents: expected } : {}) },
    headers: { 'idempotency-key': key, 'user-agent': 'test' },
    partner: { partnerId: IDS.partner, profileId: 'profile-a', role: 'owner' },
  };
  const res = fakeRes();
  let error = null;
  let reached = false;
  await gate(req, res, () => { reached = true; });
  if (reached) await redeemGift(req, res, (e) => { error = e; });
  return { status: error ? 500 : res.statusCode, body: res.body, error };
}

beforeEach(() => { db.reset(); seedBusiness(); });

test('a retry with the same key replays the original success and deducts once', async () => {
  const g = seedInstance();
  const first = await confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'k-1' });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { result: 'success', status: 'partially_redeemed', balance_cents: 3000, redeemed_cents: 2000 });
  const retry = await confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'k-1' });
  assert.equal(retry.status, 200);
  assert.deepEqual(retry.body, first.body, 'the replay is the original answer, so the confirmation screen shows the same result');
  assert.equal(row(g.id).balance_cents, 3000);
  assert.equal(successes(g.id).length, 1);
});

test('a double tap (same key, at the same time) runs once; the second gets request_in_progress', async () => {
  const g = seedInstance();
  const [a, b] = await Promise.all([
    confirm({ credential: g.redemption_token, amount: 1500, expected: 5000, key: 'tap' }),
    confirm({ credential: g.redemption_token, amount: 1500, expected: 5000, key: 'tap' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal([a, b].find((r) => r.status === 409).body.error, 'request_in_progress');
  assert.equal(row(g.id).balance_cents, 3500);
  assert.equal(successes(g.id).length, 1);
  const later = await confirm({ credential: g.redemption_token, amount: 1500, expected: 5000, key: 'tap' });
  assert.equal(later.body.balance_cents, 3500, 'after the first finished, the same key replays it');
  assert.equal(successes(g.id).length, 1);
});

test('two devices confirming the same partial at once (different keys, same seen balance): one deducts, the other is already processed', async () => {
  const g = seedInstance();
  const results = await Promise.all([
    confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'dev-a' }),
    confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'dev-b' }),
  ]);
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  const lost = results.find((r) => r.status === 409);
  assert.deepEqual(lost.body, { error: 'Redemption rejected', reason: 'balance_changed' });
  assert.equal(row(g.id).balance_cents, 3000);
  assert.equal(successes(g.id).length, 1);
  assert.equal(rejections(g.id).at(-1).reject_reason, 'balance_changed');
});

test('a re-sent confirmation without its key but with the old balance never deducts again', async () => {
  const g = seedInstance();
  await confirm({ credential: g.gift_code, amount: 2000, expected: 5000, key: 'first' });
  const resent = await confirm({ credential: g.gift_code, amount: 2000, expected: 5000, key: 'new-key' });
  assert.equal(resent.status, 409);
  assert.equal(resent.body.reason, 'balance_changed');
  assert.equal(row(g.id).balance_cents, 3000);
  assert.equal(successes(g.id).length, 1);
});

test('valid following partial redemptions keep working, down to fully redeemed', async () => {
  const g = seedInstance();
  assert.equal((await confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'p1' })).body.balance_cents, 3000);
  assert.equal((await confirm({ credential: g.redemption_token, amount: 1000, expected: 3000, key: 'p2' })).body.balance_cents, 2000);
  const last = await confirm({ credential: g.redemption_token, amount: 2000, expected: 2000, key: 'p3' });
  assert.deepEqual(last.body, { result: 'success', status: 'redeemed', balance_cents: 0, redeemed_cents: 2000 });
  const after = await confirm({ credential: g.redemption_token, amount: 100, expected: 0, key: 'p4' });
  assert.equal(after.body.reason, 'already_redeemed');
  assert.deepEqual(successes(g.id).map((r) => r.amount_cents), [2000, 1000, 2000]);
});

test('an older client without expected_balance_cents still redeems (field is optional)', async () => {
  const g = seedInstance();
  const r = await confirm({ credential: g.redemption_token, amount: 500, key: 'old' });
  assert.equal(r.status, 200);
  assert.equal(row(g.id).balance_cents, 4500);
});

test('Offer: a second confirmation with another key is already redeemed; the success body carries no amount', async () => {
  const g = seedInstance({ type: 'offer' });
  const first = await confirm({ credential: g.redemption_token, key: 'o1' });
  assert.deepEqual(first.body, { result: 'success', status: 'redeemed', balance_cents: null, redeemed_cents: null });
  const again = await confirm({ credential: g.redemption_token, key: 'o2' });
  assert.equal(again.body.reason, 'already_redeemed');
  assert.equal(successes(g.id).length, 1);
});

test('a failed commit deducts nothing, releases the key, and the safe retry with the same key redeems once', async () => {
  const g = seedInstance();
  db.failNext = { gift_redemptions: { insert: { code: 'XX000', message: 'connection reset' } } };
  const failed = await confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'retry-me' });
  assert.equal(failed.status, 500);
  assert.equal(row(g.id).balance_cents, 5000);
  assert.equal(successes(g.id).length, 0);
  assert.equal(db.rows('idempotent_requests').length, 0, 'key released, so the retry really runs');
  const retry = await confirm({ credential: g.redemption_token, amount: 2000, expected: 5000, key: 'retry-me' });
  assert.equal(retry.status, 200);
  assert.equal(row(g.id).balance_cents, 3000);
  assert.equal(successes(g.id).length, 1);
});

test('before migration 262 the balance_changed refusal is still audited, as invalid_status', async () => {
  const g = seedInstance({ balance_cents: 3000, status: 'partially_redeemed' });
  db.failNext = { gift_redemptions: { insert: { code: '23514', message: 'violates check constraint "gift_redemptions_reject_reason_check"' } } };
  const r = await confirm({ credential: g.redemption_token, amount: 1000, expected: 5000, key: 'pre-262' });
  assert.equal(r.body.reason, 'balance_changed');
  assert.equal(rejections(g.id).at(-1)?.reject_reason, 'invalid_status');
  assert.equal(row(g.id).balance_cents, 3000);
});

test('no Idempotency-Key: refused before anything runs', async () => {
  const g = seedInstance();
  const r = await confirm({ credential: g.redemption_token, amount: 1000, expected: 5000, key: undefined });
  assert.equal(r.status, 400);
  assert.equal(row(g.id).balance_cents, 5000);
});
