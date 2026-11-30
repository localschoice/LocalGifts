/**
 * Additional task #3 (30 Nov 2026): the redemption-status reads the customer's QR screen polls.
 * Scope: only status + amounts of that one Gift, offer amounts never exposed, owner filter applied, scheduled = 404, sender = 403.
 * Run: node --test --experimental-test-module-mocks __tests__/redemptionStatus.30nov.test.js
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const INSTANCES = {
  value: {
    id: '11111111-1111-4111-8111-111111111111', type: 'value', status: 'partially_redeemed', value_cents: 5000, balance_cents: 3000,
    is_gift: true, buyer_profile_id: 'buyer-1', recipient_profile_id: null, recipient_email: 'rec@example.com',
    secure_token: 'a'.repeat(64), gift_code: 'SECRETCODE', personal_message: 'secret note',
  },
  offer: {
    id: '22222222-2222-4222-8222-222222222222', type: 'offer', status: 'redeemed', value_cents: 4500, balance_cents: 0,
    is_gift: true, buyer_profile_id: null, recipient_profile_id: null, recipient_email: null, secure_token: 'b'.repeat(64),
  },
  scheduled: {
    id: '33333333-3333-4333-8333-333333333333', type: 'value', status: 'scheduled', value_cents: 2500, balance_cents: 2500,
    is_gift: true, buyer_profile_id: 'buyer-1', secure_token: 'c'.repeat(64),
  },
};
const LEDGER = {
  [INSTANCES.value.id]: [
    { redeemed_at: '2026-11-30T10:00:00Z', amount_cents: 2000, balance_after_cents: 3000, result: 'success', staff_note: 'x' },
  ],
  [INSTANCES.offer.id]: [{ redeemed_at: '2026-11-30T11:00:00Z', amount_cents: 4500, balance_after_cents: 0, result: 'success' }],
};

const calls = [];
function builder(table) {
  const q = { table, select: null, eq: {}, or: null };
  const b = {
    select: (s) => { q.select = s; return b; },
    eq: (c, v) => { q.eq[c] = v; return b; },
    or: (f) => { q.or = f; return b; },
    order: () => b,
    maybeSingle: () => {
      calls.push(q);
      const rows = Object.values(INSTANCES).filter((r) => (q.eq.id ? r.id === q.eq.id : r.secure_token === q.eq.secure_token));
      let row = rows[0] ?? null;
      // the owner filter: only the self-purchase buyer or the claimed recipient
      if (row && q.or) {
        const owner = /buyer_profile_id\.eq\.([^),]+)/.exec(q.or)[1];
        const ok = (row.is_gift === false && row.buyer_profile_id === owner) || row.recipient_profile_id === owner;
        if (!ok) row = null;
      }
      return Promise.resolve({ data: row, error: null });
    },
    then: (resolve) => {
      calls.push(q);
      return Promise.resolve({ data: LEDGER[q.eq.gift_instance_id] ?? [], error: null }).then(resolve);
    },
  };
  return b;
}
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: (t) => builder(t) } });

const { getRedemptionStatusByToken, getRedemptionStatusForOwner } = await import('../services/lg.redemptionStatus.service.js');

const ALLOWED_KEYS = ['status', 'type', 'value_cents', 'balance_cents', 'redemption_count', 'last_redemption', 'redemptions'].sort();

test('token: a Value Gift returns only status, balance and the uses', async () => {
  const r = await getRedemptionStatusByToken(INSTANCES.value.secure_token);
  assert.deepEqual(Object.keys(r.status).sort(), ALLOWED_KEYS);
  assert.equal(r.status.status, 'partially_redeemed');
  assert.equal(r.status.balance_cents, 3000);
  assert.equal(r.status.redemption_count, 1);
  assert.deepEqual(r.status.last_redemption, { redeemed_at: '2026-11-30T10:00:00Z', amount_cents: 2000, balance_after_cents: 3000 });
  const json = JSON.stringify(r);
  for (const secret of ['SECRETCODE', 'secret note', 'rec@example.com', 'buyer-1', INSTANCES.value.id, 'a'.repeat(64), 'staff_note']) {
    assert.ok(!json.includes(secret), `leaked ${secret}`);
  }
});

test('token: a Surprise never exposes a money amount', async () => {
  const r = await getRedemptionStatusByToken(INSTANCES.offer.secure_token);
  assert.equal(r.status.status, 'redeemed');
  assert.equal(r.status.value_cents, null);
  assert.equal(r.status.balance_cents, null);
  assert.equal(r.status.last_redemption.amount_cents, null);
  assert.equal(r.status.last_redemption.balance_after_cents, null);
  assert.ok(!JSON.stringify(r).includes('4500'));
});

test('token: scheduled and unknown tokens are not found', async () => {
  assert.deepEqual(await getRedemptionStatusByToken(INSTANCES.scheduled.secure_token), { error: 'not_found' });
  assert.deepEqual(await getRedemptionStatusByToken('d'.repeat(64)), { error: 'not_found' });
  assert.deepEqual(await getRedemptionStatusByToken('short'), { error: 'not_found' });
  assert.deepEqual(await getRedemptionStatusByToken(undefined), { error: 'not_found' });
});

test('token: the sender opening their own link gets not_holder; the recipient and guests get the status', async () => {
  assert.deepEqual(await getRedemptionStatusByToken(INSTANCES.value.secure_token, async () => ({ id: 'buyer-1', email: 'buyer@example.com' })), { error: 'not_holder' });
  const asRecipientEmail = await getRedemptionStatusByToken(INSTANCES.value.secure_token, async () => ({ id: 'buyer-1', email: 'REC@example.com' }));
  assert.ok(asRecipientEmail.status);
  const asOther = await getRedemptionStatusByToken(INSTANCES.value.secure_token, async () => ({ id: 'other', email: 'x@example.com' }));
  assert.ok(asOther.status);
});

test('token: a gift without a buyer account never asks for the viewer (no auth lookup per guest poll)', async () => {
  let asked = 0;
  await getRedemptionStatusByToken(INSTANCES.offer.secure_token, async () => { asked += 1; return null; });
  assert.equal(asked, 0);
});

test('owner: the ownership filter is applied and a non-owner gets null', async () => {
  calls.length = 0;
  assert.equal(await getRedemptionStatusForOwner(INSTANCES.value.id, 'stranger'), null);
  const q = calls.find((c) => c.table === 'gift_instances');
  assert.match(q.or, /recipient_profile_id\.eq\.stranger/);
  assert.ok(!/secure_token|gift_code|personal_message|recipient_email/.test(q.select), 'owner read selects only status fields');
});

test('owner: the claimed recipient gets the status', async () => {
  INSTANCES.value.recipient_profile_id = 'rec-1';
  const r = await getRedemptionStatusForOwner(INSTANCES.value.id, 'rec-1');
  assert.deepEqual(Object.keys(r).sort(), ALLOWED_KEYS);
  assert.equal(r.redemptions.length, 1);
  INSTANCES.value.recipient_profile_id = null;
});

test('controller: bad instance id is 404 without a query; token not_holder is 403', async () => {
  mock.module(path.resolve(here, '../middleware/requireCustomerAuth.js'), {
    namedExports: { getOptionalCustomer: async () => ({ id: 'buyer-1', email: 'buyer@example.com' }), requireCustomerAuth: (q, s, n) => n() },
  });
  const { getMyGiftRedemptionStatus, getRevealRedemptionStatus } = await import('../controllers/lg.redemptionStatus.controller.js');
  const res = () => { const r = { code: 0, body: null, headers: {} }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; r.set = (k, v) => { r.headers[k] = v; return r; }; return r; };
  calls.length = 0;
  const r1 = res();
  await getMyGiftRedemptionStatus({ params: { instanceId: 'not-a-uuid' }, customer: { customerId: 'x' } }, r1);
  assert.equal(r1.code, 404);
  assert.equal(calls.length, 0);
  const r2 = res();
  await getRevealRedemptionStatus({ params: { secure_token: INSTANCES.value.secure_token }, headers: {} }, r2);
  assert.equal(r2.code, 403);
  assert.equal(r2.body.code, 'not_holder');
  const r3 = res();
  await getRevealRedemptionStatus({ params: { secure_token: INSTANCES.offer.secure_token }, headers: {} }, r3);
  assert.equal(r3.code, 200);
  assert.equal(r3.headers['Cache-Control'], 'no-store');
});
