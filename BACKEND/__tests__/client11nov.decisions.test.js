/**
 * Client decisions 11 Nov 2026: one Value Gift with several amounts, exactly one category per Gift, Admin-assigned cuisines.
 * Run: node --test --experimental-test-module-mocks __tests__/client11nov.decisions.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { enabledValueCents, parseEnabledValueCents, hasNoSellableAmounts } = await import('../lib/giftAmounts.js');
const { consumerAvailability } = await import('../lib/availability.js');
const { resolveGiftChargeAmountCents, getPurchasableGift } = await import('../services/lg.checkout.service.js');
const { normalizeAmounts, updateGift } = await import('../services/business.lg.service.js');
const { budgetPriceCents, matchGive3 } = await import('../services/lg.give3.service.js');
const { setGiftClassification } = await import('../services/giftClassification.service.js');

beforeEach(() => { db.reset(); seedBusiness(); });
const giftRow = () => db.rows('gifts').find((g) => g.id === IDS.gift);
const multi = (amounts, extra = {}) => ({ type: 'value', is_flexible_value: true, enabled_value_cents: amounts, flexible_markup_cents: 0, ...extra });

// ─── Amounts per Gift ───────────────────────────────────────────────────────

test('enabled amounts: only real voucher amounts, sorted, de-duplicated; nothing for fixed Gifts and Offers', () => {
  assert.deepEqual(enabledValueCents(multi([5000, 1000, 5000, 2000])), [1000, 5000]);
  assert.deepEqual(enabledValueCents({ type: 'value', is_flexible_value: false, enabled_value_cents: [1000] }), []);
  assert.deepEqual(enabledValueCents({ type: 'offer', is_flexible_value: true, enabled_value_cents: [1000] }), []);
  assert.equal(hasNoSellableAmounts(multi(null)), true, 'the old hidden Flexible Voucher');
  assert.equal(hasNoSellableAmounts(multi([2500])), false);
  assert.deepEqual(parseEnabledValueCents([]), { ok: false, error: 'amounts_required' });
  assert.deepEqual(parseEnabledValueCents([2000]), { ok: false, error: 'invalid_amount' });
  assert.deepEqual(parseEnabledValueCents([7500, 2500]), { ok: true, value: [2500, 7500] });
});

test('sale gate: a flexible Gift sells only with enabled amounts; fixed Gifts and Offers are unaffected', () => {
  const location = { active: true, partner_id: null };
  assert.deepEqual(consumerAvailability({ gift: { status: 'published', ...multi(null) }, location }), { state: 'stopped_for_sale', reason: 'no_amounts' });
  assert.equal(consumerAvailability({ gift: { status: 'published', ...multi([2500, 5000]) }, location }).state, 'live');
  assert.equal(consumerAvailability({ gift: { status: 'published', type: 'value', is_flexible_value: false }, location }).state, 'live');
  assert.equal(consumerAvailability({ gift: { status: 'published', type: 'offer' }, location }).state, 'live');
});

test('charge: only an enabled amount can be bought (+ markup); after payment any real amount is accepted', () => {
  const gift = multi([2500, 5000], { flexible_markup_cents: 500 });
  assert.equal(resolveGiftChargeAmountCents(gift, 5000), 5500);
  assert.throws(() => resolveGiftChargeAmountCents(gift, 7500), (e) => e.code === 'invalid_selected_value_cents' && e.status === 400);
  assert.throws(() => resolveGiftChargeAmountCents(gift, null), (e) => e.code === 'invalid_selected_value_cents');
  assert.equal(resolveGiftChargeAmountCents(gift, 7500, { afterPayment: true }), 8000, 'business removed EUR 75 after the buyer paid: still issued');
  assert.equal(resolveGiftChargeAmountCents({ is_flexible_value: false, price_cents: 2500 }, 9999), 2500, 'fixed Gift: its own price');
});

test('checkout: a multi-amount Gift is purchasable; the old Flexible Voucher (no amounts) is not', async () => {
  Object.assign(giftRow(), multi(null));
  assert.equal(await getPurchasableGift(IDS.gift), null);
  Object.assign(giftRow(), multi([2500, 5000]));
  assert.ok(await getPurchasableGift(IDS.gift));
});

test('normalizeAmounts: the Gift becomes a flexible Value Gift; value/price follow the lowest amount (apps add the markup)', () => {
  const patch = { type: 'value', enabled_value_cents: [5000, 2500], flexible_markup_cents: 200 };
  normalizeAmounts(patch);
  assert.deepEqual(patch, { type: 'value', enabled_value_cents: [2500, 5000], flexible_markup_cents: 200, is_flexible_value: true, value_cents: 2500, price_cents: 2500 });
  const markupOnly = { flexible_markup_cents: 0 };
  normalizeAmounts(markupOnly, { type: 'value', flexible_markup_cents: 200, enabled_value_cents: [1000, 7500] });
  assert.equal(markupOnly.price_cents, 1000, 'a markup change keeps the lowest amount as catalog price');
  assert.throws(() => normalizeAmounts({ type: 'offer', enabled_value_cents: [2500] }), (e) => e.code === 'amounts_value_only');
  assert.throws(() => normalizeAmounts({ type: 'value', enabled_value_cents: [] }), (e) => e.code === 'amounts_required');
  assert.throws(() => normalizeAmounts({ type: 'value', enabled_value_cents: [3000] }), (e) => e.code === 'invalid_amount');
  const untouched = { title_nl: 'x' };
  normalizeAmounts(untouched);
  assert.deepEqual(untouched, { title_nl: 'x' });
});

test('business edit of a draft Gift: amounts saved and catalog fields derived', async () => {
  Object.assign(giftRow(), { status: 'draft' });
  await updateGift(IDS.gift, IDS.location, { enabled_value_cents: [10000, 2500] });
  const g = giftRow();
  assert.deepEqual(g.enabled_value_cents, [2500, 10000]);
  assert.equal(g.is_flexible_value, true);
  assert.equal(g.value_cents, 2500);
  assert.equal(g.price_cents, 2500);
});

test('Give budget: a multi-amount Gift fits when any amount does, matched at the lowest amount inside the budget', () => {
  const gift = { price_cents: 1000, amount_prices_cents: [1000, 2500, 5000, 7500], amount_values_cents: [1000, 2500, 5000, 7500] };
  assert.deepEqual(budgetPriceCents(gift, { minCents: 4000, maxCents: 6000 }), { priceCents: 5000, valueCents: 5000 });
  assert.deepEqual(budgetPriceCents(gift, { minCents: 2000, maxCents: null }), { priceCents: 2500, valueCents: 2500 });
  assert.deepEqual(budgetPriceCents(gift, { minCents: 8000, maxCents: 9000 }), { priceCents: 1000, valueCents: 1000 }, 'nothing inside or above: lowest');
  assert.deepEqual(budgetPriceCents({ ...gift, amount_prices_cents: [1000, 9000], amount_values_cents: [1000, 9000] }, { minCents: 2000, maxCents: 7500 }), { priceCents: 9000, valueCents: 9000 }, 'above the budget: the smallest overrun');
  assert.deepEqual(budgetPriceCents({ price_cents: 3000 }, { minCents: 1, maxCents: 5000 }), { priceCents: 3000, valueCents: null }, 'single-price Gift');
});

test('Give matching: one multi-amount Gift appears once, at the amount that fits', () => {
  const base = { business_live: true, gift_live: true, valid_now: true, sellable: true, location_valid: true, matching_complete: true, category_active: true, categories: new Set(['c']), category: 'c', interestKeys: new Set(), momentKeys: new Set(), distance_km: 1, rating: 0, review_count: 0 };
  const candidates = [
    { ...base, gift_id: 'multi', business_id: 'b1', gift_type: 'value', price_cents: 1000, amount_prices_cents: [1000, 5000], amount_values_cents: [1000, 5000] },
    { ...base, gift_id: 'fixed', business_id: 'b2', gift_type: 'value', price_cents: 1000 },
  ];
  const query = { preferenceKeys: new Set(), budget: { minCents: 4000, maxCents: 6000 }, radius_km: 50 };
  const r = matchGive3(candidates, query, { legacyOccasionIds: new Set() }, [], {});
  assert.deepEqual(r.pool.map((x) => x.gift.gift_id), ['multi']);
  assert.equal(r.pool[0].matchedPriceCents, 5000);
  assert.equal(r.pool[0].matchedValueCents, 5000);
});

// ─── One category per Gift, cuisines ────────────────────────────────────────

const FOOD = 'cat-food'; const SHOPS = 'cat-shops';
function seedClassification() {
  db.rows('main_categories').push({ id: FOOD, name: 'Eat & Drink', name_nl: 'Eten & Drinken', slug: 'eat-drink', is_active: true, sort_order: 2 }, { id: SHOPS, name: 'Shops', name_nl: 'Winkels', slug: 'shops', is_active: true, sort_order: 1 });
  db.rows('give3_options').push({ id: 'cui-it', kind: 'cuisine', key: 'italian', label_nl: 'Italiaans', label_en: 'Italian', display_order: 1, active: true }, { id: 'cui-gr', kind: 'cuisine', key: 'greek', label_nl: 'Grieks', label_en: 'Greek', display_order: 101, active: false });
}

test('classification: exactly one category per Gift', async () => {
  seedClassification();
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: [FOOD, SHOPS] }, 'admin-1'), { ok: false, error: 'one_category_only' });
});

test('classification: cuisines only on an Eat & Drink Gift, active ones only; saved with the classification', async () => {
  seedClassification();
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: [SHOPS], cuisineIds: ['cui-it'] }, 'admin-1'), { ok: false, error: 'cuisine_needs_food_category' });
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: [FOOD], cuisineIds: ['cui-gr'] }, 'admin-1'), { ok: false, error: 'cuisine_inactive' });
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: [FOOD], cuisineIds: ['nope'] }, 'admin-1'), { ok: false, error: 'invalid_cuisine' });
  const res = await setGiftClassification(IDS.gift, { categoryIds: [FOOD], cuisineIds: ['cui-it'] }, 'admin-1');
  assert.equal(res.ok, true);
  assert.deepEqual(db.rows('give3_gift_cuisines').map((r) => [r.gift_id, r.cuisine_id]), [[IDS.gift, 'cui-it']]);
  // moving the Gift out of Eat & Drink drops its cuisines (no invisible cuisine filter stays behind)
  assert.equal((await setGiftClassification(IDS.gift, { categoryIds: [SHOPS] }, 'admin-1')).ok, true);
  assert.equal(db.rows('give3_gift_cuisines').length, 0);
});

// ─── Store Page "Hier kom je voor" ──────────────────────────────────────────

test('Hier kom je voor (ONE MASTER 13 Nov): the Admin-chosen options in the Admin order, max 3, active only; none = empty (tile hidden)', async () => {
  const { getFindHereLabels } = await import('../services/lg.public.service.js');
  assert.deepEqual(await getFindHereLabels([]), []);
  assert.deepEqual(await getFindHereLabels(null), [], 'migration 222 not applied / nothing chosen');
  db.rows('give3_options').push(
    { id: 'c-it', kind: 'cuisine', key: 'italian', label_nl: 'Italiaans', label_en: 'Italian', display_order: 1, active: true },
    { id: 'c-th', kind: 'cuisine', key: 'thai', label_nl: 'Thais', label_en: 'Thai', display_order: 4, active: true },
    { id: 'o-din', kind: 'offer', key: 'dinner', label_nl: 'Uit eten / Diner', label_en: 'Dinner', display_order: 1, active: true },
    { id: 'c-gr', kind: 'cuisine', key: 'greek', label_nl: 'Grieks', label_en: 'Greek', display_order: 101, active: false },
  );
  assert.deepEqual((await getFindHereLabels(['c-th', 'o-din', 'c-it'])).map((l) => l.label_nl), ['Thais', 'Uit eten / Diner', 'Italiaans'], 'Admin order kept, no automatic ranking');
  assert.deepEqual((await getFindHereLabels(['c-gr', 'c-it'])).map((l) => l.label_nl), ['Italiaans'], 'a switched-off option never shows');
  assert.equal((await getFindHereLabels(['c-it', 'c-th', 'o-din', 'c-it'])).length, 3, 'never more than 3');
});

// ─── Processing costs (PC-01) ───────────────────────────────────────────────

test('payment costs: LocalGifts covers EUR 0.50; the buyer pays only the excess of the chosen method; never negative', async () => {
  const { computePaymentSurchargeCents, paymentFeeCents } = await import('../constants/paymentFees.js');
  assert.equal(computePaymentSurchargeCents('ideal', 5000), 0, 'iDEAL EUR 0.32: covered');
  assert.equal(paymentFeeCents('creditcard', 5000), 115, 'card: 0.25 + 1.8% of EUR 50');
  assert.equal(computePaymentSurchargeCents('creditcard', 5000), 65);
  assert.equal(computePaymentSurchargeCents('creditcard', 2500), 20);
  assert.equal(computePaymentSurchargeCents('creditcard', 1000), 0, 'EUR 0.43 fee: covered');
  assert.equal(computePaymentSurchargeCents('applepay', 10000), 155);
  assert.equal(computePaymentSurchargeCents(undefined, 5000), 0, 'no method chosen: Mollie page decides, nothing added');
  assert.equal(computePaymentSurchargeCents('somethingnew', 5000), 0, 'unknown method: nothing invented');
});
