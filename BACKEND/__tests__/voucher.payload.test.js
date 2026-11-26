/**
 * Voucher Strategy 1.0: what the card is given. Codes only reach the holder of a usable Gift; existing Gifts keep working without new fields.
 * Run: node --test --experimental-test-module-mocks __tests__/voucher.payload.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { buildVoucherPayload, getVoucherSource, isVoucherUsable, qrCredential, getPurchasedTerms } = await import('../services/lg.voucher.service.js');
const { getReveal, getGiftTerms } = await import('../controllers/lg.public.controller.js');

const payload = async (id, opts = { viewerIsHolder: true, qrDataUrl: 'data:qr' }) => buildVoucherPayload(await getVoucherSource(id), opts);
const res = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

beforeEach(() => { db.reset(); seedBusiness(); });

test('holder of a usable Gift: display code, QR, original amount and live balance kept apart', async () => {
  const g = seedInstance({ voucher_theme: 'yellow', status: 'partially_redeemed', balance_cents: 3200 });
  const v = await payload(g.id);
  assert.equal(v.gift_code, `${g.gift_code.slice(0, 4)}-${g.gift_code.slice(4)}`);
  assert.equal(v.qr_data_url, 'data:qr');
  assert.equal(v.status, 'PARTIALLY_REDEEMED');
  assert.equal(v.original_cents, 5000);
  assert.equal(v.remaining_cents, 3200);
  assert.equal(v.theme, 'yellow', 'the original denomination art stays after partial use');
  assert.equal(v.terms_path, `/gift-terms/${g.terms_token}`);
});

test('the theme does not change with the balance: €50 with €5 left stays yellow, also when derived', async () => {
  const g = seedInstance({ voucher_theme: null, status: 'partially_redeemed', balance_cents: 500 });
  assert.equal((await payload(g.id)).theme, 'yellow');
});

test('sender: no code, no QR', async () => {
  const g = seedInstance();
  const v = await payload(g.id, { viewerIsHolder: false, qrDataUrl: 'data:qr' });
  assert.equal(v.gift_code, null);
  assert.equal(v.qr_data_url, null);
  assert.equal(v.gift_id, g.gift_id_public);
});

test('no state but ACTIVE and PARTIALLY_REDEEMED hands out a code or QR', async () => {
  for (const [overrides, status] of [
    [{ status: 'redeemed', balance_cents: 0 }, 'REDEEMED'], [{ status: 'expired' }, 'EXPIRED'], [{ expires_at: '2020-01-01T00:00:00Z' }, 'EXPIRED'],
    [{ status: 'refunded', balance_cents: 0 }, 'REFUNDED'], [{ status: 'cancelled' }, 'BLOCKED'], [{ refund_lock: 'pending' }, 'REFUND_PENDING'], [{ refund_lock: 'failed' }, 'BLOCKED'],
  ]) {
    const g = seedInstance(overrides);
    const v = await payload(g.id);
    assert.equal(v.status, status, JSON.stringify(overrides));
    assert.equal(v.gift_code, null);
    assert.equal(v.qr_data_url, null);
    assert.equal(isVoucherUsable(await getVoucherSource(g.id)), false);
  }
});

test('Admin block: BLOCKED with a reason, no code', async () => {
  const g = seedInstance();
  db.rows('locations')[0].availability_state = 'not_redeemable';
  const v = await payload(g.id);
  assert.deepEqual([v.status, v.status_reason, v.gift_code], ['BLOCKED', 'admin_blocked', null]);
});

test('Offer: t.w.v. shown (switched on, purchaser), no amount or balance', async () => {
  // 26 Nov 2026: the t.w.v. needs "Toon waarde op de cadeaubon" in the snapshot and a purchaser viewer (showValueOnVoucher.test.js)
  const g = seedInstance({ type: 'offer', voucher_theme: 'burgundy', reference_value_cents: 7900, price_paid_cents: 5900, terms_snapshot: { amounts: { show_value_on_voucher: true } } });
  const v = await payload(g.id, { viewerIsHolder: true, viewerIsPurchaser: true, qrDataUrl: 'data:qr' });
  assert.deepEqual([v.original_cents, v.remaining_cents, v.reference_value_cents, v.theme], [null, null, 7900, 'burgundy']);
  assert.equal((await payload(g.id)).reference_value_cents, null, 'not for the recipient');
  assert.ok(!JSON.stringify(v).includes('5900'));
});

test('legacy Value Gift: colour from its amount, gift_id_public doubles as the code, QR carries it, live data fills the card', async () => {
  const g = seedInstance({ gift_id_public: 'aB3-_xY7zQ1k', gift_code: null, redemption_token: null, voucher_theme: null, terms_snapshot: null, value_cents: 2500, balance_cents: 2500 });
  const source = await getVoucherSource(g.id);
  const v = buildVoucherPayload(source, { viewerIsHolder: true, qrDataUrl: 'data:qr' });
  assert.equal(v.legacy, true);
  assert.equal(v.theme, 'blue');
  assert.equal(v.gift_code, 'aB3-_xY7zQ1k');
  assert.equal(qrCredential(source), 'aB3-_xY7zQ1k');
  assert.equal(v.business_name, 'Bistro Noor');
  assert.equal(v.city, 'Zandvoort');
  assert.equal(v.slogan_nl, 'Goed eten.');
  assert.equal(v.has_terms_snapshot, false);
});

test('legacy: a non-holder never gets the old id, it is the redemption code', async () => {
  const g = seedInstance({ gift_id_public: 'aB3-_xY7zQ1k', gift_code: null, redemption_token: null });
  const v = await payload(g.id, { viewerIsHolder: false });
  assert.equal(v.gift_id, null);
  assert.equal(v.gift_code, null);
  const terms = await getPurchasedTerms(g.terms_token);
  assert.equal(terms.gift_id, null);
  assert.ok(!JSON.stringify(terms).includes('aB3-_xY7zQ1k'));
});

test('legacy Offer without a verified t.w.v.: neutral, never a guessed colour', async () => {
  const g = seedInstance({ type: 'offer', gift_code: null, redemption_token: null, voucher_theme: null, reference_value_cents: null, price_paid_cents: 5900 });
  const v = await payload(g.id);
  assert.equal(v.theme, 'neutral');
  assert.equal(v.reference_value_cents, null);
});

test('legacy with no expires_at stays without one, the card must not invent a date', async () => {
  const g = seedInstance({ gift_code: null, redemption_token: null, expires_at: null });
  const v = await payload(g.id);
  assert.equal(v.expires_at, null);
  assert.equal(v.status, 'ACTIVE');
});

test('legacy terms page answers from live data and says so', async () => {
  const g = seedInstance({ gift_code: null, redemption_token: null, terms_snapshot: null });
  const terms = await getPurchasedTerms(g.terms_token);
  assert.equal(terms.is_snapshot, false);
  assert.equal(terms.gift.conditions_nl, 'Oud');
});

test('terms page shows the live state a static image cannot claim', async () => {
  const g = seedInstance({ status: 'partially_redeemed', balance_cents: 700 });
  const terms = await getPurchasedTerms(g.terms_token);
  assert.deepEqual([terms.status, terms.original_cents, terms.remaining_cents], ['PARTIALLY_REDEEMED', 5000, 700]);
});

test('GET terms: 404 for unknown', async () => {
  const r = res();
  await getGiftTerms({ params: { terms_token: 'x' } }, r);
  assert.equal(r.statusCode, 404);
});

test('GET reveal: holder gets the voucher with a real QR; a locked Gift gets none', async () => {
  const g = seedInstance({ is_gift: false, voucher_theme: 'yellow' });
  const r = res();
  await getReveal({ params: { secure_token: g.secure_token }, headers: {}, query: {} }, r);
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.voucher.theme, 'yellow');
  assert.match(r.body.voucher.qr_data_url, /^data:image\/png;base64,/);
  assert.equal(r.body.gift_code, r.body.voucher.gift_code);
  assert.ok(r.body.qr_code_base64 ?? r.body.qr_code ?? r.body.voucher.qr_data_url);

  const locked = seedInstance({ is_gift: false, refund_lock: 'pending' });
  const l = res();
  await getReveal({ params: { secure_token: locked.secure_token }, headers: {}, query: {} }, l);
  assert.equal(l.body.voucher.status, 'REFUND_PENDING');
  assert.equal(l.body.voucher.qr_data_url, null);
  assert.equal(l.body.gift_code, null);
});

test('GET reveal: a refunded Gift keeps a read-only card, a scheduled one shows nothing', async () => {
  const dead = seedInstance({ status: 'refunded', balance_cents: 0 });
  const r = res();
  await getReveal({ params: { secure_token: dead.secure_token }, headers: {}, query: {} }, r);
  assert.equal(r.body.voucher.status, 'REFUNDED');
  assert.equal(r.body.voucher.gift_code, null);
  const scheduled = seedInstance({ status: 'scheduled' });
  const s = res();
  await getReveal({ params: { secure_token: scheduled.secure_token }, headers: {}, query: {} }, s);
  assert.equal(s.body.voucher, null);
});

test('the location id is the only link to the seller: a snapshot keeps the business of the purchase', async () => {
  const g = seedInstance({ terms_snapshot: { version: 1, business: { name: 'Bistro Noor', city: 'Zandvoort' }, gift: { title_nl: 'Tegoed' } } });
  db.rows('locations').find((l) => l.id === IDS.location).name = 'Iets Anders';
  assert.equal((await payload(g.id)).business_name, 'Bistro Noor');
});
