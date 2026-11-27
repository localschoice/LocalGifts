/**
 * 27 Nov 2026 (client item 2): every voucher download asks the server first. An expired, cancelled or refunded Gift gets a clear
 * refusal (410 + code) and never its code or QR, also through an old Gift link; a Gift on hold gets 409.
 * Run: node --test --experimental-test-module-mocks __tests__/voucher.downloadStatus.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { voucherDownloadBlock, getVoucherSource, VOUCHER_DOWNLOAD_ERROR } = await import('../services/lg.voucher.service.js');
const { getRevealVoucherDownload } = await import('../controllers/lg.public.controller.js');
const { getMyGiftVoucherDownload } = await import('../controllers/lg.customer.controller.js');

const res = () => ({
  statusCode: 200, headers: {},
  set(k, v) { this.headers[k] = v; return this; },
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});
const viaLink = async (g) => { const r = res(); await getRevealVoucherDownload({ params: { secure_token: g.secure_token }, headers: {}, query: {} }, r); return r; };
const viaMyGifts = async (g) => { const r = res(); await getMyGiftVoucherDownload({ params: { instanceId: g.id }, customer: { customerId: 'cust-1' }, headers: {}, query: {} }, r); return r; };
const block = async (g) => voucherDownloadBlock(await getVoucherSource(g.id));

beforeEach(() => { db.reset(); seedBusiness(); });

test('helper: usable Gifts may be downloaded, ended ones are 410 with their own code', async () => {
  assert.equal(await block(seedInstance()), null);
  assert.equal(await block(seedInstance({ status: 'partially_redeemed', balance_cents: 2000 })), null);
  assert.deepEqual(await block(seedInstance({ status: 'expired' })), { httpStatus: 410, code: VOUCHER_DOWNLOAD_ERROR.EXPIRED, status: 'EXPIRED' });
  assert.deepEqual(await block(seedInstance({ status: 'cancelled' })), { httpStatus: 410, code: 'voucher_cancelled', status: 'BLOCKED' });
  assert.deepEqual(await block(seedInstance({ status: 'refunded', balance_cents: 0 })), { httpStatus: 410, code: 'voucher_refunded', status: 'REFUNDED' });
  assert.equal((await block(seedInstance({ status: 'redeemed', balance_cents: 0 }))).code, 'voucher_redeemed');
});

test('helper: the date counts even before the expiry job ran', async () => {
  const lagging = seedInstance({ status: 'delivered', expires_at: '2020-01-01T00:00:00Z' });
  assert.equal((await block(lagging)).code, 'voucher_expired');
});

test('helper: a hold (refund pending, chargeback, Admin block) is 409, a scheduled Gift is not downloadable yet', async () => {
  assert.deepEqual(await block(seedInstance({ refund_lock: 'pending' })), { httpStatus: 409, code: 'voucher_unavailable', status: 'REFUND_PENDING' });
  assert.equal((await block(seedInstance({ refund_lock: 'chargeback' }))).httpStatus, 409);
  assert.equal((await block(seedInstance({ status: 'scheduled' }))).code, 'voucher_unavailable');
  assert.equal(voucherDownloadBlock(null).httpStatus, 404);
});

test('Gift link: an active Gift returns the fresh voucher with code and QR, never cached', async () => {
  const g = seedInstance({ is_gift: false });
  const r = await viaLink(g);
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.voucher.status, 'ACTIVE');
  assert.ok(r.body.voucher.gift_code);
  assert.match(r.body.voucher.qr_data_url, /^data:image\/png;base64,/);
  assert.equal(r.headers['Cache-Control'], 'no-store');
});

test('Gift link: the status is read on every request, so a link opened before expiry is refused afterwards', async () => {
  const g = seedInstance({ is_gift: false });
  assert.equal((await viaLink(g)).statusCode, 200);
  db.rows('gift_instances').find((row) => row.id === g.id).status = 'expired';
  const r = await viaLink(g);
  assert.equal(r.statusCode, 410);
  assert.equal(r.body.code, 'voucher_expired');
  assert.equal(r.body.voucher, undefined, 'no voucher, code or QR in a refusal');
  assert.equal(JSON.stringify(r.body).includes(g.gift_code), false);
});

test('Gift link: cancelled and refunded Gifts are 410 with their own code; a scheduled one stays unknown (404)', async () => {
  assert.deepEqual([(await viaLink(seedInstance({ status: 'cancelled' }))).statusCode, (await viaLink(seedInstance({ status: 'cancelled' }))).body.code], [410, 'voucher_cancelled']);
  const refunded = await viaLink(seedInstance({ status: 'refunded', balance_cents: 0 }));
  assert.deepEqual([refunded.statusCode, refunded.body.code], [410, 'voucher_refunded']);
  assert.equal((await viaLink(seedInstance({ status: 'scheduled' }))).statusCode, 404);
  assert.equal((await viaLink({ secure_token: 'does-not-exist' })).statusCode, 404);
});

test('Gift link: a chargeback hold answers 409 without a QR', async () => {
  const r = await viaLink(seedInstance({ refund_lock: 'chargeback' }));
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.code, 'voucher_unavailable');
  assert.equal(r.body.voucher, undefined);
});

test('My Gifts: active Gift 200 with the holder voucher; expired by date, cancelled and refunded refused', async () => {
  const ok = await viaMyGifts(seedInstance({ is_gift: false }));
  assert.equal(ok.statusCode, 200);
  assert.ok(ok.body.voucher.qr_data_url);
  const lagging = await viaMyGifts(seedInstance({ expires_at: '2021-05-01T00:00:00Z' }));
  assert.deepEqual([lagging.statusCode, lagging.body.code], [410, 'voucher_expired']);
  const cancelled = await viaMyGifts(seedInstance({ status: 'cancelled' }));
  assert.deepEqual([cancelled.statusCode, cancelled.body.code], [410, 'voucher_cancelled']);
  const refunded = await viaMyGifts(seedInstance({ status: 'refunded', balance_cents: 0 }));
  assert.deepEqual([refunded.statusCode, refunded.body.code], [410, 'voucher_refunded']);
  const missing = await viaMyGifts({ id: 'inst-missing' });
  assert.equal(missing.statusCode, 404);
});
