/**
 * Gift Page refinement V2 (client pack 25 Nov 2026): the optional Menu & Prijzen reference per Gift (gifts.menu_photo_id, migration 240)
 * and the platform-wide t.w.v. rule on issued vouchers (shown only when the verified value is higher than the sale price).
 * Run: node --test --experimental-test-module-mocks __tests__/giftMenuReference.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { applyMenuPhotoReference, createGift, updateGift, getGiftByIdAndLocation, listGifts, isMissingMenuRefColumn } = await import('../services/business.lg.service.js');
const { REVIEWED_GIFT_FIELDS } = await import('../services/business.onboarding.service.js');
const { getPublishedGiftById } = await import('../services/lg.public.service.js');
const { buildVoucherPayload, getVoucherSource, getPurchasedTerms } = await import('../services/lg.voucher.service.js');

const OWN = '11111111-1111-4111-8111-111111111111';
const OWN2 = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '33333333-3333-4333-8333-333333333333';
const MISSING = { code: '42703', message: 'column gifts.menu_photo_id does not exist' };
const run = async (value) => { const f = { menu_photo_id: value }; await applyMenuPhotoReference(f, IDS.location); return f.menu_photo_id; };
const code = async (value) => { try { await run(value); return null; } catch (e) { return `${e.status} ${e.code}`; } };
const gift = (id) => db.rows('gifts').find((g) => g.id === id);

beforeEach(() => {
  db.reset();
  seedBusiness();
  db.seed('location_menu_photos', [
    { id: OWN, location_id: IDS.location, category: 'Diner', legacy_url: 'https://stub.invalid/diner.jpg', sort_order: 10 },
    { id: OWN2, location_id: IDS.location, category: 'Lunch', legacy_url: 'https://stub.invalid/lunch.jpg', sort_order: 20 },
    { id: FOREIGN, location_id: IDS.foreignLocation, category: 'Diner', legacy_url: 'https://stub.invalid/other.jpg', sort_order: 10 },
  ]);
});

test('only a menu photo of the Gift\'s own location is accepted; null / empty = no preference; omitted = untouched', async () => {
  assert.equal(await run(OWN), OWN);
  assert.equal(await code(FOREIGN), '400 invalid_menu_photo', 'another business\'s photo');
  assert.equal(await code('44444444-4444-4444-8444-444444444444'), '400 invalid_menu_photo', 'unknown photo');
  assert.equal(await code('not-a-uuid'), '400 invalid_menu_photo');
  assert.equal(await code(42), '400 invalid_menu_photo');
  assert.equal(await run(null), null);
  assert.equal(await run(''), null);
  const f = {}; await applyMenuPhotoReference(f, IDS.location); assert.ok(!('menu_photo_id' in f));
});

test('create and edit save the reference; a foreign photo is refused before anything is written', async () => {
  const created = await createGift(IDS.location, { type: 'offer', title_nl: 'Diner', title_en: 'Dinner', price_cents: 5900, reference_value_cents: 7900, menu_photo_id: OWN });
  assert.equal(created.menu_photo_id, OWN);
  await assert.rejects(createGift(IDS.location, { type: 'offer', title_nl: 'x', title_en: 'x', price_cents: 5900, menu_photo_id: FOREIGN }), (e) => e.code === 'invalid_menu_photo' && e.status === 400);
  assert.equal(db.rows('gifts').filter((g) => g.title_nl === 'x').length, 0);
  await updateGift(created.id, IDS.location, { menu_photo_id: OWN2 });
  assert.equal(gift(created.id).menu_photo_id, OWN2);
  await updateGift(created.id, IDS.location, { menu_photo_id: null });
  assert.equal(gift(created.id).menu_photo_id, null, 'cleared = "Geen voorkeur"');
  await assert.rejects(updateGift(created.id, IDS.location, { menu_photo_id: FOREIGN }), (e) => e.code === 'invalid_menu_photo');
});

test('the reference is a reviewed, customer-visible field: a live Gift\'s change goes to Admin review', async () => {
  assert.ok(REVIEWED_GIFT_FIELDS.includes('menu_photo_id'));
  const res = await updateGift(IDS.offer, IDS.location, { menu_photo_id: OWN });
  assert.equal(gift(IDS.offer).menu_photo_id, undefined, 'the live Gift is not changed yet');
  assert.equal(res.pending_change_request?.proposed_fields?.menu_photo_id, OWN);
});

test('before migration 240: reads, creates and edits still work without the column', async () => {
  assert.ok(isMissingMenuRefColumn(MISSING));
  assert.ok(isMissingMenuRefColumn({ code: 'PGRST204', message: "Could not find the 'menu_photo_id' column of 'gifts' in the schema cache" }));
  assert.ok(!isMissingMenuRefColumn({ code: '42703', message: 'column gifts.other does not exist' }));

  db.failNext = { gifts: { select: MISSING } };
  assert.equal((await getGiftByIdAndLocation(IDS.gift, IDS.location)).id, IDS.gift);
  db.failNext = { gifts: { select: MISSING } };
  assert.equal((await listGifts(IDS.location)).length, 2);

  db.failNext = { gifts: { insert: MISSING } };
  const created = await createGift(IDS.location, { type: 'value', title_nl: 'T', title_en: 'T', price_cents: 5000, value_cents: 5000, menu_photo_id: OWN });
  assert.equal(created.title_nl, 'T');
  assert.ok(!('menu_photo_id' in gift(created.id)), 'retried without the column');

  db.rows('partners')[0].onboarding_status = 'in_review'; // writes through (no review staging) for this check
  db.failNext = { gifts: { update: MISSING } };
  await updateGift(IDS.gift, IDS.location, { title_nl: 'Nieuw', menu_photo_id: OWN });
  assert.equal(gift(IDS.gift).title_nl, 'Nieuw');
  assert.ok(!('menu_photo_id' in gift(IDS.gift)));
});

test('public Gift detail returns menu_photo_id (null when unset, and null before the migration)', async () => {
  gift(IDS.offer).menu_photo_id = OWN;
  assert.equal((await getPublishedGiftById(IDS.offer)).menu_photo_id, OWN);
  assert.equal((await getPublishedGiftById(IDS.gift)).menu_photo_id ?? null, null);
  db.failNext = { gifts: { select: MISSING } };
  const before = await getPublishedGiftById(IDS.offer);
  assert.equal(before.id, IDS.offer);
  assert.equal(before.menu_photo_id, null);
});

test('public Gift detail: together_approved only for an Admin-approved Together "yes"; the approval stamp itself is not public', async () => {
  Object.assign(gift(IDS.offer), { together_eligible: 'yes', together_verified_at: null });
  assert.equal((await getPublishedGiftById(IDS.offer)).together_approved, false);
  gift(IDS.offer).together_verified_at = '2026-11-20T10:00:00Z';
  const approved = await getPublishedGiftById(IDS.offer);
  assert.equal(approved.together_approved, true);
  assert.ok(!('together_verified_at' in approved));
  Object.assign(gift(IDS.offer), { together_eligible: 'no' });
  assert.equal((await getPublishedGiftById(IDS.offer)).together_approved, false);
});

test('issued voucher: t.w.v. only when the verified value is higher than the sale price (colour untouched)', async () => {
  // 26 Nov 2026: printed only with "Toon waarde op de cadeaubon" on and for the purchaser (showValueOnVoucher.test.js); a Self Receive
  // purchaser is used here so the price rule itself is what is checked.
  const snap = (price) => ({ amounts: { price_cents: price, reference_value_cents: 13500, value_cents: null, show_value_on_voucher: true } });
  const higher = seedInstance({ type: 'offer', is_gift: false, voucher_theme: 'burgundy', reference_value_cents: 13500, terms_snapshot: snap(11500) });
  const equal = seedInstance({ type: 'offer', is_gift: false, voucher_theme: 'burgundy', reference_value_cents: 13500, terms_snapshot: snap(13500) });
  const noPrice = seedInstance({ type: 'offer', is_gift: false, voucher_theme: 'burgundy', reference_value_cents: 13500, terms_snapshot: { amounts: { show_value_on_voucher: true } } });
  const v = async (row) => buildVoucherPayload(await getVoucherSource(row.id), { viewerIsHolder: true, viewerIsPurchaser: true, qrDataUrl: null });
  assert.equal((await v(higher)).reference_value_cents, 13500);
  const eq = await v(equal);
  assert.equal(eq.reference_value_cents, null);
  assert.equal(eq.theme, 'burgundy');
  assert.equal((await v(noPrice)).reference_value_cents, 13500, 'no snapshot price to compare: unchanged');
  assert.equal((await getPurchasedTerms(equal.terms_token)).reference_value_cents, null);
  assert.equal((await getPurchasedTerms(higher.terms_token)).reference_value_cents, 13500);
});

test('public Gift detail: business_usage_options = the business\'s Business Preferences fulfilment options (null when none / unavailable)', async () => {
  db.seed('give3_options', [
    { id: 'opt-on', kind: 'service', key: 'on_site', label_nl: 'In de zaak', label_en: 'In store', active: true },
    { id: 'opt-pick', kind: 'service', key: 'pickup', label_nl: 'Afhalen', label_en: 'Pickup', active: true },
    { id: 'opt-del', kind: 'service', key: 'delivery', label_nl: 'Bezorgen', label_en: 'Delivery', active: true },
  ]);
  db.seed('location_give_options', []);
  assert.equal((await getPublishedGiftById(IDS.offer)).business_usage_options, null, 'nothing chosen');
  db.seed('location_give_options', [{ location_id: IDS.location, option_id: 'opt-pick' }, { location_id: IDS.location, option_id: 'opt-on' }, { location_id: IDS.foreignLocation, option_id: 'opt-del' }]);
  assert.deepEqual((await getPublishedGiftById(IDS.offer)).business_usage_options, ['on_site', 'pickup'], 'own choice, fixed order');
  db.failNext = { location_give_options: { select: { code: '42P01', message: 'relation "location_give_options" does not exist' } } };
  const before = await getPublishedGiftById(IDS.offer);
  assert.equal(before.id, IDS.offer, 'the page still loads before migration 235');
  assert.equal(before.business_usage_options, null);
});
