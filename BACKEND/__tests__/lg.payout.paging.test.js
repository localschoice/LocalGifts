/**
 * Payout figures must not stop at the API row limit. The harness cuts every response at 1000 rows without warning, the way PostgREST's
 * max-rows does, so an unpaged read in these paths loses rows here exactly as it would in production.
 * Run: node --test --experimental-test-module-mocks __tests__/lg.payout.paging.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { fetchAllRows, fetchAllRowsIn } = await import('../lib/supabasePaging.js');
const { default: supabaseAdmin } = await import('../config/supabaseAdmin.js');
const {
  getQualifyingGiftInstancesForPartner, getUnredeemedGiftInstancesForPartner, getUpcomingLgPayableForPartner, getLgPayoutBatchHistoryForPartner, getLgFinanceSummaryForLocation,
} = await import('../services/lg.payout.service.js');
const { getCanonicalLgFinancialOverview } = await import('../services/lg.financial.service.js');
const { getQualifyingCardRedemptionsForPartner } = await import('../services/lg.card.service.js');
const { listLgVendorPayoutOverview } = await import('../services/admin.lgPayouts.service.js');

const pad = (n) => String(n).padStart(6, '0');
const CAP = 1000;

/** `n` redeemed Gifts of €10 each. Each instance has one successful redemption. */
function seedRedeemed(n) {
  db.seed('gift_instances', Array.from({ length: n }, (_, i) => ({
    id: `inst-${pad(i)}`, location_id: IDS.location, type: 'value', status: 'redeemed', price_paid_cents: 1000, value_cents: 1000, balance_cents: 0,
    gift_id_public: `LG-${pad(i)}`, updated_at: new Date(Date.UTC(2026, 0, 1) + (n - i) * 60000).toISOString(), created_at: '2026-01-01T00:00:00.000Z',
  })));
  db.seed('gift_redemptions', Array.from({ length: n }, (_, i) => ({ id: `red-${pad(i)}`, gift_instance_id: `inst-${pad(i)}`, location_id: IDS.location, amount_cents: 1000, result: 'success', redeemed_at: '2026-02-01T00:00:00.000Z' })));
}

function seedBatchRows(n) {
  db.seed('lg_payout_batches', [{ id: 'batch-1', partner_id: IDS.partner, status: 'paid', payable_cents: n * 1000, created_at: '2026-03-01T00:00:00.000Z', paid_at: '2026-03-02T00:00:00.000Z' }]);
  db.seed('lg_payout_batch_gift_instances', Array.from({ length: n }, (_, i) => ({ id: `line-${pad(i)}`, batch_id: 'batch-1', gift_instance_id: `inst-${pad(i)}`, amount_cents: 1000 })));
}

beforeEach(() => {
  db.reset();
  seedBusiness();
  db.rowCap = CAP;
});

test('the harness really cuts an unpaged read at the cap', async () => {
  seedRedeemed(CAP + 500);
  const { data } = await supabaseAdmin.from('gift_redemptions').select('id');
  assert.equal(data.length, CAP);
});

test('fetchAllRows reads past the cap without repeating a row', async () => {
  seedRedeemed(2500);
  const rows = await fetchAllRows(() => supabaseAdmin.from('gift_redemptions').select('id'));
  assert.equal(rows.length, 2500);
  assert.equal(new Set(rows.map((r) => r.id)).size, 2500);
});

test('fetchAllRows also finishes when the server limit is below its page size', async () => {
  db.rowCap = 300;
  seedRedeemed(700);
  assert.equal((await fetchAllRows(() => supabaseAdmin.from('gift_redemptions').select('id'))).length, 700);
});

test('fetchAllRows throws on a failed page instead of returning the rows so far', async () => {
  seedRedeemed(10);
  db.failNext.gift_redemptions = { select: { code: 'XX000', message: 'boom' } };
  await assert.rejects(fetchAllRows(() => supabaseAdmin.from('gift_redemptions').select('id')), (e) => e.code === 'XX000');
});

test('fetchAllRowsIn splits long id lists and removes repeats', async () => {
  seedRedeemed(450);
  const ids = db.rows('gift_redemptions').map((r) => r.gift_instance_id);
  const rows = await fetchAllRowsIn('gift_instance_id', [...ids, ...ids], () => supabaseAdmin.from('gift_redemptions').select('id, gift_instance_id'));
  assert.equal(rows.length, 450);
  assert.deepEqual(await fetchAllRowsIn('gift_instance_id', [], () => supabaseAdmin.from('gift_redemptions').select('id')), []);
});

test('redemptions past the cap are payable, and the list and the total agree', async () => {
  seedRedeemed(1300);
  const qualifying = await getQualifyingGiftInstancesForPartner(IDS.partner);
  assert.equal(qualifying.length, 1300);
  assert.equal(qualifying.reduce((s, i) => s + i.amount_cents, 0), 1300000);
  const upcoming = await getUpcomingLgPayableForPartner(IDS.partner);
  assert.equal(upcoming.gross_cents, 1300000);
  assert.equal(upcoming.gift_count, 1300);
});

test('batch rows past the cap still count: nothing already batched is paid a second time', async () => {
  seedRedeemed(1300);
  seedBatchRows(1200);
  const qualifying = await getQualifyingGiftInstancesForPartner(IDS.partner);
  assert.equal(qualifying.length, 100);
  assert.deepEqual(qualifying.map((q) => q.id).sort()[0], 'inst-001200');
  const metrics = await getCanonicalLgFinancialOverview({ partnerId: IDS.partner });
  assert.equal(metrics.payable_gross_cents, 100000);
  assert.equal(metrics.payouts_completed_cents, 1200000);
});

test('another business filling the batch table does not hide this business\'s batch rows', async () => {
  seedRedeemed(5);
  db.seed('lg_payout_batches', [{ id: 'batch-other', partner_id: 'partner-b', status: 'paid', payable_cents: 0 }, { id: 'batch-1', partner_id: IDS.partner, status: 'paid', payable_cents: 5000 }]);
  db.seed('lg_payout_batch_gift_instances', Array.from({ length: 1500 }, (_, i) => ({ id: `a-line-${pad(i)}`, batch_id: 'batch-other', gift_instance_id: `other-${pad(i)}`, amount_cents: 1000 })));
  db.seed('lg_payout_batch_gift_instances', Array.from({ length: 5 }, (_, i) => ({ id: `z-line-${pad(i)}`, batch_id: 'batch-1', gift_instance_id: `inst-${pad(i)}`, amount_cents: 1000 })));
  assert.deepEqual(await getQualifyingGiftInstancesForPartner(IDS.partner), []);
});

test('a partly batched instance still shows only its remainder', async () => {
  seedRedeemed(1);
  db.seed('gift_redemptions', [{ id: 'red-extra', gift_instance_id: 'inst-000000', location_id: IDS.location, amount_cents: 500, result: 'success', redeemed_at: '2026-02-02T00:00:00.000Z' }]);
  db.seed('lg_payout_batches', [{ id: 'batch-1', partner_id: IDS.partner, status: 'paid', payable_cents: 1000 }]);
  db.seed('lg_payout_batch_gift_instances', [{ id: 'line-1', batch_id: 'batch-1', gift_instance_id: 'inst-000000', amount_cents: 1000 }]);
  const [row] = await getQualifyingGiftInstancesForPartner(IDS.partner);
  assert.equal(row.amount_cents, 500);
});

test('qualifying instances stay oldest first, which is the order payout requests allocate in', async () => {
  seedRedeemed(1200);
  const list = await getQualifyingGiftInstancesForPartner(IDS.partner);
  const times = list.map((i) => new Date(i.updated_at).getTime());
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.equal(list[0].id, 'inst-001199');
});

test('card redemptions past the cap are payable and batched ones are excluded', async () => {
  db.seed('lg_card_redemptions', Array.from({ length: 1400 }, (_, i) => ({ id: `card-${pad(i)}`, location_id: IDS.location, amount_cents: 200, result: 'success', redeemed_at: '2026-02-01T00:00:00.000Z' })));
  db.seed('lg_payout_batches', [{ id: 'batch-c', partner_id: IDS.partner, status: 'paid', payable_cents: 0 }]);
  db.seed('lg_payout_batch_card_redemptions', Array.from({ length: 1100 }, (_, i) => ({ id: `cl-${pad(i)}`, batch_id: 'batch-c', lg_card_redemption_id: `card-${pad(i)}`, amount_cents: 200 })));
  assert.equal((await getQualifyingCardRedemptionsForPartner(IDS.partner)).length, 300);
  assert.equal((await getCanonicalLgFinancialOverview({ partnerId: IDS.partner })).payable_gross_cents, 60000);
});

test('the platform-wide figures read past the cap too', async () => {
  seedRedeemed(1300);
  seedBatchRows(1200);
  const metrics = await getCanonicalLgFinancialOverview();
  assert.equal(metrics.value_redeemed_cents, 1300000);
  assert.equal(metrics.payable_gross_cents, 100000);
});

test('outstanding Gifts and the finance overview read past the cap, in their old order', async () => {
  db.seed('gift_instances', Array.from({ length: 1100 }, (_, i) => ({
    id: `open-${pad(i)}`, location_id: IDS.location, type: 'value', status: 'delivered', price_paid_cents: 1000, value_cents: 1000, balance_cents: 1000, gift_id_public: `LG-O${pad(i)}`,
    delivered_at: i === 0 ? null : new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString(), created_at: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString(),
  })));
  const open = await getUnredeemedGiftInstancesForPartner(IDS.partner);
  assert.equal(open.length, 1100);
  assert.equal(open[0].id, 'open-001099');
  assert.equal(open.at(-1).delivered_at, null);

  const finance = await getLgFinanceSummaryForLocation(IDS.location, IDS.partner);
  assert.equal(finance.transactions.length, 1100);
  assert.equal(finance.summary.payments_received_cents, 1100000);
  assert.equal(finance.transactions[0].gift_instance_id, 'open-001099');
});

test('batch history reads past the cap, newest first', async () => {
  db.seed('lg_payout_batches', Array.from({ length: 1050 }, (_, i) => ({ id: `b-${pad(i)}`, partner_id: IDS.partner, status: 'paid', payable_cents: 1, created_at: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString() })));
  const history = await getLgPayoutBatchHistoryForPartner(IDS.partner);
  assert.equal(history.length, 1050);
  assert.equal(history[0].id, 'b-001049');
});

test('the Admin payout list keeps its figures and its last payout', async () => {
  seedRedeemed(1200);
  db.seed('partner_payout_details', [{ id: 'd1', partner_id: IDS.partner, verification_status: 'verified' }]);
  db.seed('lg_payout_batches', [
    { id: 'b-old', partner_id: IDS.partner, status: 'paid', payable_cents: 100, paid_at: '2026-01-01T00:00:00.000Z' },
    { id: 'b-new', partner_id: IDS.partner, status: 'paid', payable_cents: 200, paid_at: '2026-06-01T00:00:00.000Z' },
  ]);
  const row = (await listLgVendorPayoutOverview()).find((r) => r.partner_id === IDS.partner);
  assert.equal(row.payable_cents, 1200000);
  assert.equal(row.last_payout.amount_cents, 200);
});
