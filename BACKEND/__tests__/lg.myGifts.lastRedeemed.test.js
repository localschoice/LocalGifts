/**
 * ONE MASTER 13 Nov 2026 §10: My Gifts cards show the real "used on" date. listReceivedGifts / listBoughtGifts attach
 * `last_redeemed_at` from the redemption ledger to (partly) redeemed rows only, with one ledger query per page.
 * Run: node --test --experimental-test-module-mocks __tests__/lg.myGifts.lastRedeemed.test.js
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROWS = [
  { id: 'a', status: 'delivered' },
  { id: 'b', status: 'partially_redeemed' },
  { id: 'c', status: 'redeemed' },
];
const LEDGER = [
  { gift_instance_id: 'c', redeemed_at: '2026-10-12T10:00:00Z' },
  { gift_instance_id: 'b', redeemed_at: '2026-11-01T10:00:00Z' },
  { gift_instance_id: 'b', redeemed_at: '2026-10-01T10:00:00Z' },
];
const calls = [];
function builder(table) {
  const q = { table, inIds: null };
  const b = {
    select: () => b, or: () => b, eq: () => b, order: () => b, range: () => b,
    in: (col, vals) => { if (col === 'gift_instance_id') q.inIds = vals; return b; },
    then: (resolve) => {
      calls.push(q);
      if (table === 'gift_instances') return Promise.resolve({ data: ROWS, error: null, count: ROWS.length }).then(resolve);
      return Promise.resolve({ data: LEDGER.filter((r) => q.inIds.includes(r.gift_instance_id)), error: null }).then(resolve);
    },
  };
  return b;
}
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: (t) => builder(t), rpc: async () => ({ data: null, error: null }) } });

const { listReceivedGifts, listBoughtGifts } = await import('../services/lg.customer.service.js');

test('received: used date attached only to redeemed / partly redeemed rows, latest ledger entry wins', async () => {
  calls.length = 0;
  const res = await listReceivedGifts('cust-1', { filter: 'all' });
  const byId = Object.fromEntries(res.items.map((r) => [r.id, r]));
  assert.equal(byId.a.last_redeemed_at, undefined);
  assert.equal(byId.b.last_redeemed_at, '2026-11-01T10:00:00Z');
  assert.equal(byId.c.last_redeemed_at, '2026-10-12T10:00:00Z');
  assert.ok(res.items.every((r) => r.role === 'received'));
  const ledger = calls.filter((c) => c.table === 'gift_redemptions');
  assert.equal(ledger.length, 1, 'one ledger query per page');
  assert.deepEqual(ledger[0].inIds.sort(), ['b', 'c']);
});

test('bought: same rule; no ledger query when nothing was redeemed', async () => {
  calls.length = 0;
  ROWS.splice(0, ROWS.length, { id: 'x', status: 'delivered' });
  const res = await listBoughtGifts('cust-1', { filter: 'active' });
  assert.equal(res.items[0].last_redeemed_at, undefined);
  assert.equal(res.items[0].role, 'self');
  assert.equal(calls.filter((c) => c.table === 'gift_redemptions').length, 0);
});
