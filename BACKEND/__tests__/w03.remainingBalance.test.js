/**
 * W03 Remaining balance: the card keeps the original denomination and colour after partial use, the balance comes from successful redemptions, and
 * only a usable Gift hands out a code or can be redeemed. Every redemption route (public scan, business scan, PIN) ends in redeemGiftInstance.
 * Run: node --test --experimental-test-module-mocks __tests__/w03.remainingBalance.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, mollie, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { redeemGiftInstance } = await import('../services/lg.scan.service.js');
const { getVoucherSource, buildVoucherPayload } = await import('../services/lg.voucher.service.js');
const { computeGiftExpiry } = await import('../services/lg.webhook.service.js');

const hundred = (over = {}) => seedInstance({ value_cents: 10000, balance_cents: 10000, price_paid_cents: 10000, voucher_theme: 'ivory', ...over });
const redeem = (credential, amount_cents = 100) => redeemGiftInstance({ gift_id_public: credential, amount_cents, locationId: IDS.location, device: 'test' });
const holder = async (g) => buildVoucherPayload(await getVoucherSource(g.id), { viewerIsHolder: true, qrDataUrl: 'data:image/png;base64,qr' });
const ledger = (g) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === g.id && r.result === 'success');

beforeEach(() => { db.reset(); mollie.reset(); seedBusiness(); });

test('unused €100: ivory, full balance, code and QR for the holder', async () => {
  const v = await holder(hundred());
  assert.deepEqual([v.theme, v.original_cents, v.remaining_cents, v.status], ['ivory', 10000, 10000, 'ACTIVE']);
  assert.ok(v.gift_code);
  assert.ok(v.qr_data_url);
});

test('€100 with €7 left keeps €100 ivory, shows €7 apart, and €7 is value minus successful redemptions', async () => {
  const g = hundred();
  await redeem(g.gift_code, 5000);
  await redeem(g.gift_code, 99999); // rejected, must not count
  await redeem(g.gift_code, 4300);
  const v = await holder(g);
  assert.deepEqual([v.theme, v.original_cents, v.remaining_cents, v.status], ['ivory', 10000, 700, 'PARTIALLY_REDEEMED']);
  assert.equal(10000 - ledger(g).reduce((n, r) => n + r.amount_cents, 0), v.remaining_cents);
  assert.ok(v.gift_code, 'a partly used Gift stays usable');
  assert.equal((await redeem(g.gift_code, 800)).result, 'rejected');
  assert.equal((await redeem(g.gift_code, 700)).result, 'success');
});

test('a Gift from before the voucher columns gets its colour from the original value, never from the balance', async () => {
  const v = await holder(seedInstance({ gift_code: null, redemption_token: null, voucher_theme: null, value_cents: 10000, balance_cents: 700, status: 'partially_redeemed' }));
  assert.deepEqual([v.theme, v.original_cents, v.remaining_cents], ['ivory', 10000, 700]);
});

const CLOSED = {
  'fully redeemed': [{ status: 'redeemed', balance_cents: 0 }, 'REDEEMED'],
  refunded: [{ status: 'refunded', balance_cents: 0, refunded_amount_cents: 10000 }, 'REFUNDED'],
  cancelled: [{ status: 'cancelled' }, 'BLOCKED'],
  expired: [{ status: 'expired' }, 'EXPIRED'],
  'past its date, job not run yet': [{ expires_at: '2020-01-01T00:00:00Z' }, 'EXPIRED'],
  'refund pending': [{ refund_lock: 'pending' }, 'REFUND_PENDING'],
  'refund failed': [{ refund_lock: 'failed' }, 'BLOCKED'],
};

for (const [name, [state, status]] of Object.entries(CLOSED)) {
  test(`${name}: original artwork stays, no code or QR, code and QR token and old id all refused`, async () => {
    const g = hundred(state);
    const old = hundred({ ...state, gift_code: null, redemption_token: null });
    const v = await holder(g);
    assert.deepEqual([v.theme, v.original_cents, v.status], ['ivory', 10000, status]);
    assert.equal(v.gift_code, null);
    assert.equal(v.qr_data_url, null);
    const balances = [g, old].map((x) => x.balance_cents);
    for (const credential of [g.gift_code, g.redemption_token, old.gift_id_public]) {
      assert.equal((await redeem(credential)).result, 'rejected', credential);
    }
    assert.equal(ledger(g).length + ledger(old).length, 0);
    assert.deepEqual([g, old].map((x) => db.rows('gift_instances').find((i) => i.id === x.id).balance_cents), balances);
  });
}

test('Admin-blocked business: no code, redemption refused', async () => {
  db.rows('locations').find((l) => l.id === IDS.location).availability_state = 'not_redeemable';
  const g = hundred();
  const v = await holder(g);
  assert.deepEqual([v.status, v.status_reason, v.gift_code], ['BLOCKED', 'admin_blocked', null]);
  assert.equal((await redeem(g.gift_code)).result, 'rejected');
});

test('a Gift-ID on a new Gift redeems nothing', async () => {
  const g = hundred();
  assert.notEqual((await redeem(g.gift_id_public)).result, 'success');
});

test('expiry: never below 24 months, for Value and Offer, whatever the Gift says', () => {
  const from = new Date('2026-11-02T15:22:00Z');
  const twoYears = new Date('2028-11-02T00:00:00Z');
  for (const gift of [{ type: 'value', validity_days: 365 }, { type: 'offer', validity_days: 30 }, { type: 'value', validity_days: null }, {}]) {
    assert.ok(computeGiftExpiry(gift, from) >= twoYears, JSON.stringify(gift));
  }
  assert.ok(computeGiftExpiry({ validity_days: 1000 }, from) > new Date('2029-07-01T00:00:00Z'), 'a longer period stays longer');
});

test('a Gift issued with a one-year date shows that real date, it is not silently restated', async () => {
  const v = await holder(hundred({ expires_at: '2027-11-02T15:22:00Z' }));
  assert.equal(v.expires_at, '2027-11-02T15:22:00Z');
});
