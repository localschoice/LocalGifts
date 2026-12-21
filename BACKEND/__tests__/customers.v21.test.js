/**
 * Customers V2.1 (client brief 21 Dec 2026): returning share, average redeemed value per recognised customer, and the Customer activity
 * Top 5 (Recent / Gift count / Gift value) with partial redemptions counted once, summed actual amounts, unknown values never ranked as
 * a number, tie-breaks, name fallback to a stable business reference, and no raw profile ids in the response.
 * Run: node --test --experimental-test-module-mocks __tests__/customers.v21.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const customers = await import('../services/business.customers.service.js');

const NOW = new Date('2026-12-21T12:00:00Z'); // 30d period = 22 Nov .. 21 Dec (Amsterdam)
const C = ['cust-1', 'cust-2', 'cust-3', 'cust-4', 'cust-5', 'cust-6', 'cust-7'];
let n = 0;
function redeem(instance, { at, verified, amount = null, location = IDS.location }) {
  n += 1;
  db.seed('gift_redemptions', [{
    id: `red-${n}`, gift_instance_id: instance.id, location_id: location, result: 'success', redeemed_at: at, amount_cents: amount,
    ...(verified ? { verified_redeemer_profile_id: verified } : {}),
  }]);
}
const gift = (extra = {}) => seedInstance({ is_gift: true, ...extra });

beforeEach(() => {
  db.reset();
  seedBusiness();
  db.seed('profiles', [{ id: 'cust-1', name: 'Sophie de Vries' }, { id: 'cust-2', name: 'Daan Jansen' }, { id: 'cust-3', name: '' }]);
});

const overview = (sort) => customers.getCustomersOverview(IDS.location, { period: '30d', sort, now: NOW });

test('returning share and average value per recognised customer', async () => {
  const a = gift(); redeem(a, { at: '2026-12-01T10:00:00Z', verified: C[0], amount: 2000 });
  redeem(a, { at: '2026-12-02T10:00:00Z', verified: C[0], amount: 1000 }); // partial: same Gift once, amounts summed
  const b = gift(); redeem(b, { at: '2026-12-03T10:00:00Z', verified: C[0], amount: 500 });
  const c = gift(); redeem(c, { at: '2026-12-04T10:00:00Z', verified: C[1], amount: 1500 });
  const o = await overview();
  assert.equal(o.counts.recognised, 2);
  assert.equal(o.counts.returning, 1);
  assert.equal(o.counts.returning_pct, 50);
  assert.equal(o.counts.avg_value_cents, Math.round((2000 + 1000 + 500 + 1500) / 2));
});

test('zero recognised customers: ratio and average are undefined, not 0', async () => {
  const o = await overview();
  assert.equal(o.counts.recognised, 0);
  assert.equal(o.counts.returning_pct, null);
  assert.equal(o.counts.avg_value_cents, null);
  assert.deepEqual(o.activity.items, []);
});

test('Offer Gift without an amount uses the existing valuation (price paid); unknown value gives no average', async () => {
  const offer = gift({ type: 'offer', price_paid_cents: 5900 });
  redeem(offer, { at: '2026-12-05T10:00:00Z', verified: C[0] });
  let o = await overview();
  assert.equal(o.counts.avg_value_cents, 5900);
  const unknown = gift({ type: 'offer', price_paid_cents: null, value_cents: null });
  redeem(unknown, { at: '2026-12-06T10:00:00Z', verified: C[1] });
  o = await overview('value');
  assert.equal(o.counts.avg_value_cents, null);
  const row = o.activity.items.find((r) => r.name === 'Daan Jansen');
  assert.equal(row.value_cents, null);
  assert.equal(o.activity.items[0].name, 'Sophie de Vries'); // known value ranks above unknown
});

test('three rankings, tie-breaks, top five only, each customer once', async () => {
  // cust-1: 3 Gifts, €30, last 10 Dec; cust-2: 1 Gift €80, last 15 Dec; cust-3..7: 1 Gift €10 on 1..5 Dec
  for (const d of ['01', '05', '10']) redeem(gift(), { at: `2026-12-${d}T10:00:00Z`, verified: C[0], amount: 1000 });
  redeem(gift(), { at: '2026-12-15T10:00:00Z', verified: C[1], amount: 8000 });
  C.slice(2).forEach((id, i) => redeem(gift(), { at: `2026-12-0${i + 1}T09:00:00Z`, verified: id, amount: 1000 }));
  // one anonymous redemption never becomes a customer
  redeem(gift(), { at: '2026-12-20T10:00:00Z', amount: 9999 });

  const recent = (await overview('recent')).activity;
  assert.equal(recent.sort, 'recent');
  assert.equal(recent.items.length, 5);
  assert.deepEqual(recent.items.map((r) => r.rank), [1, 2, 3, 4, 5]);
  assert.equal(recent.items[0].name, 'Daan Jansen');
  assert.equal(recent.items[1].name, 'Sophie de Vries');
  assert.equal(new Set(recent.items.map((r) => r.reference)).size, 5);

  const count = (await overview('count')).activity.items;
  assert.equal(count[0].name, 'Sophie de Vries');
  assert.equal(count[0].gift_count, 3);
  assert.equal(count[1].name, 'Daan Jansen'); // tie on 1 Gift: newest redemption first

  const value = (await overview('value')).activity.items;
  assert.equal(value[0].name, 'Daan Jansen');
  assert.equal(value[0].value_cents, 8000);
  assert.equal(value[1].value_cents, 3000);
});

test('name fallback is a stable business reference; no raw profile ids anywhere in the response', async () => {
  redeem(gift(), { at: '2026-12-10T10:00:00Z', verified: C[2], amount: 1000 }); // empty name
  redeem(gift(), { at: '2026-12-11T10:00:00Z', verified: C[4], amount: 1000 }); // no profile row
  const o = await overview();
  for (const r of o.activity.items) {
    assert.equal(r.name, null);
    assert.match(r.reference, /^[0-9A-F]{4}$/);
  }
  assert.equal(o.activity.items[0].reference, customers.customerReference(IDS.location, C[4]));
  assert.notEqual(customers.customerReference(IDS.location, C[4]), customers.customerReference(IDS.foreignLocation, C[4]));
  const json = JSON.stringify(o);
  for (const id of C) assert.ok(!json.includes(id), `raw id ${id} leaked`);
});

test('activity uses only redemptions inside the period, history outside it is not summed', async () => {
  const a = gift();
  redeem(a, { at: '2026-10-01T10:00:00Z', verified: C[0], amount: 4000 }); // before the period
  redeem(a, { at: '2026-12-10T10:00:00Z', verified: C[0], amount: 1000 });
  const [row] = (await overview()).activity.items;
  assert.equal(row.gift_count, 1);
  assert.equal(row.value_cents, 1000);
  assert.equal(row.last_redeemed_at, '2026-12-10T10:00:00.000Z');
});

test('refunded / cancelled Gifts are excluded; timezone comes from the location', async () => {
  redeem(gift({ status: 'refunded' }), { at: '2026-12-10T10:00:00Z', verified: C[0], amount: 1000 });
  redeem(gift({ status: 'cancelled' }), { at: '2026-12-11T10:00:00Z', verified: C[1], amount: 1000 });
  const o = await overview();
  assert.equal(o.counts.recognised, 0);
  assert.deepEqual(o.activity.items, []);
  assert.equal(o.timezone, 'Europe/Amsterdam');
  db.rows('locations')[0].timezone = 'Europe/London';
  assert.equal((await overview()).timezone, 'Europe/London');
});

test('missing schema: counts and activity not available, never a false 0', async () => {
  db.failNext.gift_redemptions = { select: { code: '42703', message: 'column gift_redemptions.verified_redeemer_profile_id does not exist' } };
  const o = await overview();
  assert.deepEqual(o.counts, { available: false });
  assert.equal(o.activity.available, false);
});
