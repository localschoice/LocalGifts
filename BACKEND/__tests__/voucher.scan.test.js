/**
 * Voucher Strategy 1.0, spec sections 6 and 7: credentials, redemption, business separation and rate limiting.
 * Run: node --test --experimental-test-module-mocks __tests__/voucher.scan.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const scan = await import('../services/lg.scan.service.js');
const { checkGift, redeemGift, getRecentRedemptions } = await import('../controllers/lg.scan.controller.js');
const { checkGift: businessCheck } = await import('../controllers/business.lg.scan.controller.js');

const { redeemGiftInstance, getGiftInstanceForScan, checkGiftCodeRateLimited, listRecentRedemptions } = scan;
const redeem = (credential, amount_cents, locationId = IDS.location) => redeemGiftInstance({ gift_id_public: credential, amount_cents, locationId, device: 'test' });
const successes = (id) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === id && r.result === 'success');
const rejections = (id) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === id && r.result === 'rejected');
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);

function fakeRes() {
  return { statusCode: 200, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
}
const callCheck = async (credential, { token = 'scan-a', ip = '10.0.0.1' } = {}) => {
  const res = fakeRes();
  await checkGift({ params: { scan_token: token, gift_id_public: credential }, ip, headers: {} }, res);
  return res;
};

beforeEach(() => { db.reset(); seedBusiness(); });

test('Value €50: redeem €18, €12, €20 leaves €32 / €20 / €0, then fully redeemed', async () => {
  const g = seedInstance();
  assert.equal((await redeem(g.gift_code, 1800)).instance.balance_cents, 3200);
  assert.equal(row(g.id).status, 'partially_redeemed');
  assert.equal((await redeem(g.gift_code, 1200)).instance.balance_cents, 2000);
  const last = await redeem(g.gift_code, 2000);
  assert.equal(last.instance.balance_cents, 0);
  assert.equal(row(g.id).status, 'redeemed');
  assert.deepEqual(successes(g.id).map((r) => r.balance_after_cents), [3200, 2000, 0]);
  const after = await redeem(g.gift_code, 100);
  assert.deepEqual([after.result, after.reason], ['rejected', 'already_redeemed']);
});

test('Value: over balance, zero, negative and fractional amounts are rejected without touching the balance', async () => {
  const g = seedInstance();
  for (const amount of [5001, 0, -100, 10.5, undefined]) {
    const r = await redeem(g.gift_code, amount);
    assert.deepEqual([r.result, r.reason], ['rejected', 'over_balance'], String(amount));
  }
  assert.equal(row(g.id).balance_cents, 5000);
});

test('two simultaneous redemptions of the full balance: one wins, no overspend, one ledger entry', async () => {
  const g = seedInstance();
  const results = await Promise.all([redeem(g.gift_code, 5000), redeem(g.gift_code, 5000)]);
  assert.equal(results.filter((r) => r.result === 'success').length, 1);
  assert.equal(results.filter((r) => r.result === 'rejected').length, 1);
  assert.equal(row(g.id).balance_cents, 0);
  assert.equal(successes(g.id).length, 1);
});

test('many concurrent partial redemptions: the ledger adds up exactly and the balance never goes negative', async () => {
  const g = seedInstance();
  const results = await Promise.all(Array.from({ length: 8 }, () => redeem(g.gift_code, 1500)));
  const won = results.filter((r) => r.result === 'success').length;
  const spent = successes(g.id).reduce((sum, r) => sum + r.amount_cents, 0);
  assert.ok(row(g.id).balance_cents >= 0);
  assert.equal(row(g.id).balance_cents, 5000 - spent);
  assert.equal(spent, won * 1500);
  assert.ok(won <= 3);
});

test('Offer: redeemed once; a second scan is rejected, even concurrently', async () => {
  const g = seedInstance({ type: 'offer' });
  assert.equal((await redeem(g.gift_code)).result, 'success');
  assert.equal(row(g.id).status, 'redeemed');
  const again = await redeem(g.gift_code);
  assert.deepEqual([again.result, again.reason], ['rejected', 'already_redeemed']);
  assert.equal(successes(g.id).length, 1);

  const h = seedInstance({ type: 'offer' });
  const results = await Promise.all([redeem(h.gift_code), redeem(h.gift_code), redeem(h.gift_code)]);
  assert.equal(results.filter((r) => r.result === 'success').length, 1);
  assert.equal(successes(h.id).length, 1);
});

test('foreign business: rejected as wrong_location for every Gift state, no redemption', async () => {
  const offer = seedInstance({ type: 'offer' });
  const r = await redeem(offer.gift_code, undefined, IDS.foreignLocation);
  assert.deepEqual([r.result, r.reason], ['rejected', 'wrong_location']);
  assert.equal(row(offer.id).status, 'delivered');
  const expired = seedInstance({ expires_at: '2020-01-01T00:00:00Z' });
  assert.equal((await redeem(expired.gift_code, 100, IDS.foreignLocation)).reason, 'wrong_location');
  const refunded = seedInstance({ status: 'refunded' });
  assert.equal((await redeem(refunded.gift_code, 100, IDS.foreignLocation)).reason, 'wrong_location');
});

test('foreign business: the Check response carries no recipient, buyer, balance or Gift-ID, on both entry points', async () => {
  const g = seedInstance({ recipient_name: 'Anna', buyer_name: 'Bram' });
  const res = await callCheck(g.gift_code, { token: 'scan-b' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.redeemable_here, false);
  for (const field of ['recipient_name', 'buyer_name', 'balance_cents', 'value_cents', 'gift_id_public', 'gift_title', 'expires_at', 'status']) assert.equal(res.body[field], undefined, field);

  const r = fakeRes();
  await businessCheck({ params: { locationId: IDS.foreignLocation, giftIdPublic: g.gift_code }, redeemPin: { locationId: IDS.foreignLocation }, headers: {} }, r, (e) => { throw e; });
  assert.equal(r.body.redeemable_here, false);
  assert.equal(r.body.recipient_name, undefined);
});

test('own business: the Check response still carries what staff need, and the public Gift-ID', async () => {
  const g = seedInstance({ recipient_name: 'Anna' });
  const res = await callCheck(g.redemption_token);
  assert.equal(res.body.redeemable_here, true);
  assert.equal(res.body.recipient_name, 'Anna');
  assert.equal(res.body.gift_id_public, g.gift_id_public);
  assert.equal(res.body.balance_cents, 5000);
});

test('recent redemptions at a foreign location do not show the other business\'s Gift', async () => {
  const g = seedInstance({ recipient_name: 'Anna' });
  await redeem(g.gift_code, 100, IDS.foreignLocation);
  const { redemptions } = await listRecentRedemptions(IDS.foreignLocation);
  assert.equal(redemptions.length, 1);
  assert.equal(redemptions[0].gift_instance, null);
  assert.equal(redemptions[0].balance_before_cents, null);
  await redeem(g.gift_code, 100);
  const own = await listRecentRedemptions(IDS.location);
  assert.equal(own.redemptions[0].gift_instance.gift_id_public, g.gift_id_public);
});

test('expired, refunded, cancelled and Admin-blocked Gifts are rejected by code and by QR token', async () => {
  const cases = [
    [{ expires_at: '2020-01-01T00:00:00Z' }, 'expired'],
    [{ status: 'expired' }, 'expired'],
    [{ status: 'refunded', balance_cents: 0 }, 'invalid_status'],
    [{ status: 'cancelled' }, 'invalid_status'],
  ];
  for (const [overrides, reason] of cases) {
    const g = seedInstance(overrides);
    for (const credential of [g.gift_code, g.redemption_token]) {
      const r = await redeem(credential, 100);
      assert.deepEqual([r.result, r.reason], ['rejected', reason], JSON.stringify(overrides));
    }
    assert.equal(successes(g.id).length, 0);
  }
  const blocked = seedInstance();
  db.rows('gifts').find((x) => x.id === IDS.gift).availability_state = 'not_redeemable';
  assert.equal((await redeem(blocked.gift_code, 100)).reason, 'not_redeemable');
  assert.equal((await redeem(blocked.redemption_token, 100)).reason, 'not_redeemable');
});

test('a refund lock blocks redemption, pending and failed alike', async () => {
  for (const refund_lock of ['pending', 'failed']) {
    const g = seedInstance({ refund_lock });
    assert.deepEqual((({ result, reason }) => [result, reason])(await redeem(g.gift_code, 100)), ['rejected', 'refund_locked']);
    assert.equal((await getGiftInstanceForScan(g.gift_code)).live_eligibility, 'refund_locked');
    assert.equal(row(g.id).balance_cents, 5000);
  }
});

test('a scheduled Gift is not redeemable yet', async () => {
  const g = seedInstance({ status: 'scheduled', expires_at: null });
  assert.equal((await redeem(g.gift_code, 100)).reason, 'not_yet_delivered');
});

test('the public Gift-ID of a new Gift is not a credential', async () => {
  const g = seedInstance();
  assert.equal(await getGiftInstanceForScan(g.gift_id_public), null);
  assert.equal((await redeem(g.gift_id_public, 100)).result, 'not_found');
  assert.equal(row(g.id).balance_cents, 5000);
  assert.equal((await callCheck(g.gift_id_public)).statusCode, 404);
});

test('legacy: a Gift issued before Voucher 1.0 keeps redeeming with its gift_id_public', async () => {
  const g = seedInstance({ gift_id_public: 'aB3-_xY7zQ1k', gift_code: null, redemption_token: null });
  assert.equal((await getGiftInstanceForScan(g.gift_id_public)).id, g.id);
  assert.equal((await redeem(g.gift_id_public, 1000)).result, 'success');
  assert.equal(await getGiftInstanceForScan('ab3-_xy7zq1k'), null, 'stays an exact, case-sensitive match');
});

test('manual Gift-code: case, spaces and hyphens do not matter', async () => {
  const g = seedInstance({ gift_code: 'ABCD2345' });
  for (const typed of ['ABCD2345', 'abcd2345', 'ABCD-2345', 'abcd-2345', ' abcd 2345 ']) assert.equal((await getGiftInstanceForScan(typed))?.id, g.id, typed);
});

test('QR camera unavailable: the typed Gift-code redeems through the same path as the QR token', async () => {
  const g = seedInstance();
  const formatted = `${g.gift_code.slice(0, 4)}-${g.gift_code.slice(4)}`;
  assert.equal((await redeem(formatted, 1000)).result, 'success');
  assert.equal((await redeem(g.redemption_token, 1000)).result, 'success');
  assert.equal(row(g.id).balance_cents, 3000);
});

test('rate limit: the 4th wrong code starts a cooldown, identical for any near-miss, and audits once', async () => {
  const g = seedInstance();
  for (let i = 0; i < 3; i += 1) assert.equal((await checkGiftCodeRateLimited(`WRONG${i}XX`, IDS.location)).outcome, 'not_found');
  const fourth = await checkGiftCodeRateLimited('ABCD9999', IDS.location);
  assert.equal(fourth.outcome, 'not_found');
  assert.ok(fourth.retryAfterSeconds > 0);
  const locked = await checkGiftCodeRateLimited(g.gift_code, IDS.location);
  assert.equal(locked.outcome, 'rate_limited');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows('audit_events').filter((a) => a.action === 'gift_code_lockout').length, 1);
});

test('rate limit: POST redeem respects the same lockout and counts its own misses', async () => {
  const g = seedInstance();
  const res = fakeRes();
  const req = (credential) => ({ body: { scan_token: 'scan-a', gift_id_public: credential, amount_cents: 100 }, headers: {}, partner: { partnerId: IDS.partner, profileId: 'owner', role: 'owner' } });
  for (let i = 0; i < 4; i += 1) await redeemGift(req(`GUESS${i}ZZ`), fakeRes());
  await redeemGift(req(g.gift_code), res);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.error, 'rate_limited');
  assert.equal(row(g.id).balance_cents, 5000);
});

test('rate limit: the public Check route also limits per IP, across locations', async () => {
  for (let i = 0; i < 2; i += 1) await callCheck(`GUESSA${i}Z`, { token: 'scan-a', ip: '10.9.9.9' });
  for (let i = 0; i < 2; i += 1) await callCheck(`GUESSB${i}Z`, { token: 'scan-b', ip: '10.9.9.9' });
  const res = await callCheck('GUESSC1Z', { token: 'scan-a', ip: '10.9.9.9' });
  assert.equal(res.statusCode, 429);
  assert.equal((await callCheck('GUESSD1Z', { token: 'scan-b', ip: '10.1.1.1' })).statusCode, 404, 'another IP is not locked out');
});

test('a Check never redeems', async () => {
  const g = seedInstance();
  await callCheck(g.redemption_token);
  await callCheck(g.gift_code);
  assert.equal(row(g.id).balance_cents, 5000);
  assert.equal(db.rows('gift_redemptions').length, 0);
  assert.ok(getRecentRedemptions);
});

test('wrong-location and other rejected attempts land in the ledger for audit', async () => {
  const g = seedInstance();
  await redeem(g.gift_code, 100, IDS.foreignLocation);
  await redeem(g.gift_code, 999999);
  assert.deepEqual(rejections(g.id).map((r) => r.reject_reason), ['wrong_location', 'over_balance']);
});

// #70 (19 Nov 2026): staff handed the recipient's Gift link can check and redeem the Gift with that link's token.
test('the Gift-link token (secure_token) opens the same Gift at the staff check, and redeems it', async () => {
  const link = 'a'.repeat(63) + '1';
  const g = seedInstance({ secure_token: link });
  const found = await getGiftInstanceForScan(link);
  assert.equal(found?.id, g.id);
  assert.equal((await redeem(link, 1000)).instance.balance_cents, 4000);
  assert.equal(await getGiftInstanceForScan('b'.repeat(64)), null);
});
