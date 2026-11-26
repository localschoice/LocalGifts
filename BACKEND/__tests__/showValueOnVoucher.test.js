/**
 * Client request 26 Nov 2026: "Toon waarde op de cadeaubon" / "Show value on voucher" in the Surprise Gift Maker (gifts.show_value_on_voucher,
 * migration 242). Off by default. On = the t.w.v. is printed for the purchaser only, never for the gift's recipient (Reveal, recipient's
 * voucher, terms page). Frozen in the terms snapshot; the voucher colour is untouched.
 * Run: node --test --experimental-test-module-mocks __tests__/showValueOnVoucher.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { createGift, updateGift, getGiftByIdAndLocation, listGifts, duplicateGift, isMissingGiftColumn } = await import('../services/business.lg.service.js');
const { REVIEWED_GIFT_FIELDS } = await import('../services/business.onboarding.service.js');
const { buildVoucherPayload, buildTermsSnapshot, getVoucherSource, getPurchasedTerms, valueShownTo } = await import('../services/lg.voucher.service.js');
const { getGiftTemplateById } = await import('../services/lg.checkout.service.js');
const { getReveal } = await import('../controllers/lg.public.controller.js');

const MISSING = { code: '42703', message: 'column gifts.show_value_on_voucher does not exist' };
const gift = (id) => db.rows('gifts').find((g) => g.id === id);
const res = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const snap = (show, price = 5900) => ({ version: 1, amounts: { price_cents: price, reference_value_cents: 7900, value_cents: null, ...(show === undefined ? {} : { show_value_on_voucher: show }) } });
const offer = (show, extra = {}) => seedInstance({ type: 'offer', voucher_theme: 'burgundy', reference_value_cents: 7900, terms_snapshot: snap(show), ...extra });
const payload = async (row, opts) => buildVoucherPayload(await getVoucherSource(row.id), { viewerIsHolder: true, ...opts });

beforeEach(() => { db.reset(); seedBusiness(); });

test('Gift Maker: unchecked by default, saved and changed on edit, a Choice Gift never keeps it, copies keep it', async () => {
  const plain = await createGift(IDS.location, { type: 'offer', title_nl: 'Diner', title_en: 'Dinner', price_cents: 5900, reference_value_cents: 7900 });
  assert.ok(!plain.show_value_on_voucher, 'not sent = off (the column default)');
  const on = await createGift(IDS.location, { type: 'offer', title_nl: 'Diner', title_en: 'Dinner', price_cents: 5900, reference_value_cents: 7900, show_value_on_voucher: true });
  assert.equal(on.show_value_on_voucher, true);
  assert.equal((await getGiftByIdAndLocation(on.id, IDS.location)).show_value_on_voucher, true, 'loaded on edit');
  await updateGift(on.id, IDS.location, { show_value_on_voucher: false });
  assert.equal(gift(on.id).show_value_on_voucher, false);
  await updateGift(on.id, IDS.location, { show_value_on_voucher: 'yes' });
  assert.equal(gift(on.id).show_value_on_voucher, false, 'only a real true switches it on');
  const value = await createGift(IDS.location, { type: 'value', title_nl: 'T', title_en: 'T', price_cents: 5000, value_cents: 5000, show_value_on_voucher: true });
  assert.equal(value.show_value_on_voucher, false, 'Surprise only');
  await updateGift(on.id, IDS.location, { show_value_on_voucher: true });
  const copy = await duplicateGift(on.id, IDS.location);
  assert.equal(copy.show_value_on_voucher, true);
});

test('customer-visible: a live Gift\'s change goes to Admin review', async () => {
  assert.ok(REVIEWED_GIFT_FIELDS.includes('show_value_on_voucher'));
  gift(IDS.offer).show_value_on_voucher = false;
  const out = await updateGift(IDS.offer, IDS.location, { show_value_on_voucher: true });
  assert.equal(gift(IDS.offer).show_value_on_voucher, false, 'not applied before review');
  assert.equal(out.pending_change_request?.proposed_fields?.show_value_on_voucher, true);
});

/** Runs `fn` as if migration 242 were not applied: any gifts query that names the column (select list or written row) fails like Postgres. */
async function withoutColumn(fn) {
  const original = db.client.from;
  db.client.from = (table) => {
    const q = original(table);
    if (table !== 'gifts') return q;
    let names = false;
    const select = q.select.bind(q);
    q.select = (cols, opts) => { if (String(cols ?? '').includes('show_value_on_voucher')) names = true; return select(cols, opts); };
    const run = q.run.bind(q);
    q.run = () => (names || (q.payload && 'show_value_on_voucher' in q.payload) ? { data: null, error: MISSING } : run());
    return q;
  };
  try { return await fn(); } finally { db.client.from = original; }
}

test('before migration 242: reads, creates, edits, review staging and the checkout read work without the column', async () => {
  assert.ok(isMissingGiftColumn(MISSING, 'show_value_on_voucher'));
  assert.ok(isMissingGiftColumn({ code: 'PGRST204', message: "Could not find the 'show_value_on_voucher' column of 'gifts' in the schema cache" }, 'show_value_on_voucher'));
  assert.ok(!isMissingGiftColumn(MISSING, 'menu_photo_id'));

  await withoutColumn(async () => {
    assert.equal((await getGiftByIdAndLocation(IDS.offer, IDS.location)).id, IDS.offer);
    assert.equal((await listGifts(IDS.location)).length, 2);
    const created = await createGift(IDS.location, { type: 'offer', title_nl: 'X', title_en: 'X', price_cents: 5900, reference_value_cents: 7900, show_value_on_voucher: true });
    assert.equal(created.title_nl, 'X');
    assert.ok(!('show_value_on_voucher' in gift(created.id)), 'retried without the column');

    db.rows('partners')[0].onboarding_status = 'in_review'; // writes through (no review staging)
    await updateGift(created.id, IDS.location, { title_nl: 'Nieuw', show_value_on_voucher: true });
    assert.equal(gift(created.id).title_nl, 'Nieuw');
    assert.ok(!('show_value_on_voucher' in gift(created.id)));

    db.rows('partners')[0].onboarding_status = 'live';
    const staged = await updateGift(IDS.offer, IDS.location, { title_nl: 'Live nieuw', show_value_on_voucher: true });
    assert.equal(staged.pending_change_request?.proposed_fields?.title_nl, 'Live nieuw');
    assert.ok(!('show_value_on_voucher' in staged.pending_change_request.proposed_fields), 'nothing staged for a missing column');

    assert.equal((await getGiftTemplateById(IDS.offer)).id, IDS.offer);
  });
});

test('terms snapshot freezes the choice (Surprise only); a later edit does not change a sold voucher', async () => {
  const g = gift(IDS.offer);
  g.show_value_on_voucher = true;
  const s = buildTermsSnapshot({ ...g, location: null }, null, { valueCents: null, priceCents: 5900 });
  assert.equal(s.amounts.show_value_on_voucher, true);
  assert.equal(buildTermsSnapshot({ ...gift(IDS.gift), show_value_on_voucher: true }, null, { valueCents: 5000, priceCents: 5000 }).amounts.show_value_on_voucher, false);
  assert.equal(buildTermsSnapshot({ ...g, show_value_on_voucher: undefined }, null, { valueCents: null, priceCents: 5900 }).amounts.show_value_on_voucher, false, 'missing column = off');

  const sold = offer(true, { is_gift: false });
  g.show_value_on_voucher = false; // the business switches it off afterwards
  assert.equal((await payload(sold, { viewerIsPurchaser: true })).reference_value_cents, 7900, 'the sold voucher keeps what was bought');
});

test('payload per viewer: off = nobody; on = the purchaser only; colour always unchanged', async () => {
  const off = offer(false);
  const on = offer(true);
  const old = offer(undefined); // sold before this release
  for (const row of [off, old]) {
    assert.equal((await payload(row, { viewerIsPurchaser: true })).reference_value_cents, null);
    assert.equal((await payload(row, { viewerIsPurchaser: false })).reference_value_cents, null);
  }
  assert.equal((await payload(on, { viewerIsPurchaser: true })).reference_value_cents, 7900, 'purchaser');
  assert.equal((await payload(on, { viewerIsPurchaser: false })).reference_value_cents, null, 'recipient');
  assert.equal((await payload(on, {})).reference_value_cents, null, 'default = not the purchaser');
  for (const row of [off, on, old]) assert.equal((await payload(row, {})).theme, 'burgundy');
  const equal = seedInstance({ type: 'offer', voucher_theme: 'burgundy', reference_value_cents: 7900, terms_snapshot: snap(true, 7900) });
  assert.equal((await payload(equal, { viewerIsPurchaser: true })).reference_value_cents, null, 'the Gift Page V2 rule still applies (not above the price)');
  assert.equal(valueShownTo(null), false);
});

test('Gift Reveal: a gift\'s recipient (and the sender opening that link) never get the value; a Self Receive purchaser does', async () => {
  const reveal = async (row) => { const r = res(); await getReveal({ params: { secure_token: row.secure_token }, headers: {}, query: {} }, r); return r.body; };
  const gifted = offer(true, { is_gift: true, recipient_email: 'r@stub.invalid' });
  const body = await reveal(gifted);
  assert.equal(body.voucher.reference_value_cents, null);
  // (the stub DB embeds the whole gifts row in `gift`; the real select only takes texts + image there, so it is left out of this check)
  const { gift: _embedded, qr_code_base64: _qr, ...rest } = body;
  assert.ok(!JSON.stringify({ ...rest, voucher: { ...rest.voucher, qr_data_url: null } }).includes('7900'), 'the value appears nowhere in the recipient payload');
  assert.equal(body.voucher.theme, 'burgundy');

  const self = offer(true, { is_gift: false });
  assert.equal((await reveal(self)).voucher.reference_value_cents, 7900);
  const selfOff = offer(false, { is_gift: false });
  assert.equal((await reveal(selfOff)).voucher.reference_value_cents, null);

  const deadGift = offer(true, { is_gift: true, status: 'refunded' });
  assert.equal((await reveal(deadGift)).voucher.reference_value_cents, null);
});

test('terms page (the link on the card, no viewer): only a Self Receive Gift with the switch on shows the value', async () => {
  const gifted = offer(true, { is_gift: true });
  const self = offer(true, { is_gift: false });
  const selfOff = offer(false, { is_gift: false });
  assert.equal((await getPurchasedTerms(gifted.terms_token)).reference_value_cents, null);
  assert.equal((await getPurchasedTerms(self.terms_token)).reference_value_cents, 7900);
  assert.equal((await getPurchasedTerms(selfOff.terms_token)).reference_value_cents, null);
});

test('My Gifts: the recipient\'s own copy has no value; a Self Receive purchaser and the buyer\'s Given view do (when on)', async () => {
  const { getMyGiftDetail, getGivenDetail } = await import('../controllers/lg.customer.controller.js');
  const call = async (handler, id) => { const r = res(); await handler({ params: { instanceId: id }, customer: { customerId: 'cust-1' }, query: {}, headers: {} }, r); return r; };
  const received = offer(true, { is_gift: true, recipient_profile_id: 'cust-1', buyer_profile_id: 'cust-2' });
  const mine = offer(true, { is_gift: false, buyer_profile_id: 'cust-1' });
  const given = offer(true, { is_gift: true, buyer_profile_id: 'cust-1', recipient_profile_id: 'cust-2' });
  const givenOff = offer(false, { is_gift: true, buyer_profile_id: 'cust-1', recipient_profile_id: 'cust-2' });

  const r1 = await call(getMyGiftDetail, received.id);
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.body.role, 'received');
  assert.equal(r1.body.voucher.reference_value_cents, null, 'recipient');
  assert.equal(r1.body.voucher.theme, 'burgundy');
  const r2 = await call(getMyGiftDetail, mine.id);
  assert.equal(r2.body.voucher.reference_value_cents, 7900, 'Self Receive purchaser');
  const r3 = await call(getGivenDetail, given.id);
  assert.equal(r3.statusCode, 200);
  assert.equal(r3.body.voucher.reference_value_cents, 7900, 'buyer\'s Given view');
  assert.equal((await call(getGivenDetail, givenOff.id)).body.voucher.reference_value_cents, null, 'switched off: not even the buyer');
});
