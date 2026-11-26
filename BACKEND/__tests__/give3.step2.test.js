/**
 * Give 1.0 Step 2 "Specifieke voorkeuren": dimension rules, results and live counts share one predicate (06 Nov Give brief sections 04,
 * 05, 06 acceptance example, 07 counts; counts rule 10 Nov 2026).
 * Run: node --test --experimental-test-module-mocks __tests__/give3.step2.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/voucherHarness.js';

const { passesStep2, emptyStep2, computeStep2Counts, DIMENSION_KEYS } = await import('../services/lg.give3.step2.service.js');
const { matchGive3 } = await import('../services/lg.give3.service.js');
const { parseStep2, step2OptionKeys } = await import('../controllers/lg.give3.controller.js');

const base = { business_live: true, gift_live: true, valid_now: true, sellable: true, location_valid: true, matching_complete: true, category_active: true, categories: new Set(['c']), category: 'c', interestKeys: new Set(), momentKeys: new Set(), distance_km: 1, rating: 0, review_count: 0 };
const gift = (id, type, price, tags) => ({ ...base, gift_id: id, business_id: `b-${id}`, gift_type: type, price_cents: price, optionTags: new Set(tags) });
const sel = (over) => ({ ...emptyStep2(), ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, k === 'giftType' ? v : new Set(v)])) });
const ids = (r) => r.pool.map((x) => x.gift.gift_id).sort();
const run = (cands, step2, budget = { minCents: 1, maxCents: null }) => matchGive3(cands, { preferenceKeys: new Set(), budget, radius_km: 50, step2 }, { legacyOccasionIds: new Set() }, []);

test('dimension rules: OR inside Aanbod / cuisines / environment; AND for diet and accessibility; dimensions combine with AND', () => {
  const g = gift('g', 'offer', 5000, ['who:for_two', 'offer:dinner', 'cuisine:italian', 'diet:vegan', 'accessibility:wheelchair']);
  assert.equal(passesStep2(g, sel({})), true, 'nothing selected = no filter');
  assert.equal(passesStep2(g, sel({ offer: ['dinner', 'high_tea'] })), true, 'OR: one of the alternatives is enough');
  assert.equal(passesStep2(g, sel({ offer: ['high_tea'] })), false);
  assert.equal(passesStep2(g, sel({ diet: ['vegan', 'halal'] })), false, 'AND: every selected diet must be verified');
  assert.equal(passesStep2(g, sel({ accessibility: ['wheelchair'] })), true);
  assert.equal(passesStep2(g, sel({ accessibility: ['wheelchair', 'accessible_toilet'] })), false, 'unknown is not confirmed');
  assert.equal(passesStep2(g, sel({ offer: ['dinner'], cuisine: ['thai'] })), false, 'dimensions are AND');
  assert.equal(passesStep2(g, sel({ giftType: 'value' })), false, 'Gift Type single-select');
  assert.equal(passesStep2(g, sel({ giftType: 'offer', cuisine: ['italian', 'thai'] })), true);
});

test('"Met wie?" removed (client 26 Nov 2026): no who dimension, a stale who selection never restricts results', () => {
  assert.equal(DIMENSION_KEYS.includes('who'), false);
  assert.equal('who' in emptyStep2(), false);
  const g = gift('g', 'offer', 5000, ['offer:dinner']); // no who option confirmed
  assert.equal(passesStep2(g, { ...emptyStep2(), who: new Set(['for_two']) }), true, 'a who selection is ignored');
});

test('acceptance example (brief section 06, without Met wie?): Offer + Diner + EUR 50-100: only exact Gifts qualify', () => {
  const cands = [
    gift('ok', 'offer', 7500, ['who:for_two', 'offer:dinner']),
    gift('hightea', 'offer', 7500, ['who:for_two', 'offer:high_tea']),
    gift('cheap', 'offer', 4950, ['who:for_two', 'offer:dinner']),
    gift('value', 'value', 7500, ['who:for_two', 'offer:dinner']),
    gift('notwo', 'offer', 7500, ['offer:dinner']),
  ];
  const r = run(cands, sel({ offer: ['dinner'], giftType: 'offer' }), { minCents: 5001, maxCents: 10000 });
  assert.deepEqual(ids(r), ['notwo', 'ok'], 'a Gift without the Voor twee option is no longer excluded');
});

test('counts: OR can raise, AND can lower, Gift Type replaces; selected options show the current pool; distinct Gifts; same rules as results', () => {
  const cands = [
    gift('a', 'offer', 3000, ['who:for_two', 'offer:dinner', 'accessibility:wheelchair']),
    gift('b', 'offer', 3000, ['who:for_group', 'offer:dinner']),
    gift('c', 'value', 3000, ['who:for_two', 'offer:high_tea', 'accessibility:wheelchair', 'accessibility:accessible_toilet']),
    gift('d', 'value', 99999, ['who:for_two']), // over budget: never counted
  ];
  const budget = { minCents: 1, maxCents: 5000 };
  const keys = { offer: ['dinner', 'high_tea'], cuisine: ['italian'], diet: [], environment: [], accessibility: ['wheelchair', 'accessible_toilet'], facility: [], service: [] };
  const current = sel({ offer: ['dinner'] });
  const poolIds = (s) => run(cands, s, budget).pool.map((x) => x.gift.gift_id);
  const c = computeStep2Counts(current, keys, poolIds);
  assert.equal(c.offer.dinner, 2, 'selected: the current pool (a, b)');
  assert.equal(c.offer.high_tea, 3, 'OR alternative: the pool grows (a, b, c)');
  assert.equal(c.accessibility.wheelchair, 1, 'dinner AND wheelchair: a');
  assert.equal(c.accessibility.accessible_toilet, 0, 'AND: nobody with dinner');
  assert.equal(c.cuisine.italian, 0, 'confirmed zero is 0, never invented');
  assert.deepEqual(c.gift_type, { value: 0, offer: 2 }, 'single-select: replaces');
  assert.equal('who' in c, false, 'no counts for Met wie?');
  // every count equals the size of the real result pool for that selection
  assert.equal(c.accessibility.wheelchair, run(cands, sel({ offer: ['dinner'], accessibility: ['wheelchair'] }), budget).pool.length);
});

test('params: Step 2 keys are validated against the active taxonomy; "all" means no filter; a stale who param is ignored', () => {
  const taxonomy = { step2: { who: [{ key: 'for_two' }], offer_groups: [{ key: 'A', offers: [{ key: 'dinner' }] }, { key: 'B', offers: [{ key: 'practical_services' }] }, { key: 'D', offers: [{ key: 'practical_services' }] }], cuisines: [{ key: 'italian' }], diets: [], environment: [], accessibility: [], facilities: [], services: [] } };
  assert.deepEqual(step2OptionKeys(taxonomy).offer, ['dinner', 'practical_services'], 'a shared offering is one key');
  assert.equal('who' in step2OptionKeys(taxonomy), false, 'no who options are counted');
  const okRes = parseStep2({ who: 'for_two', offers: 'dinner', cuisines: 'all', gift_type: 'offer' }, taxonomy);
  assert.equal(okRes.error, undefined);
  assert.equal('who' in okRes.step2, false, 'who param ignored');
  assert.equal(okRes.step2.cuisine.size, 0);
  assert.equal(okRes.step2.giftType, 'offer');
  assert.equal(parseStep2({ who: 'no_such_key' }, taxonomy).error, undefined, 'even an unknown who key is ignored, not a 400');
  assert.equal(parseStep2({ offers: 'massage' }, taxonomy).error.code, 'unknown_offer');
  assert.equal(parseStep2({ gift_type: 'cash' }, taxonomy).error.code, 'unknown_gift_type');
});

test('Admin classification: Step 2 options saved per Gift; diet only on Eat & Drink; switched-off options refused', async () => {
  const { db, IDS, seedBusiness } = await import('./helpers/voucherHarness.js');
  const { setGiftClassification } = await import('../services/giftClassification.service.js');
  db.reset(); seedBusiness();
  db.rows('main_categories').push({ id: 'food', name: 'Eat & Drink', slug: 'eat-drink', is_active: true, sort_order: 1 }, { id: 'shops', name: 'Shops', slug: 'shops', is_active: true, sort_order: 2 });
  db.rows('give3_options').push(
    { id: 'o-two', kind: 'who', key: 'for_two', active: true, display_order: 2 },
    { id: 'o-din', kind: 'offer', key: 'dinner', active: true, display_order: 1, parent_id: 'grp-a' },
    { id: 'o-veg', kind: 'diet', key: 'vegan', active: true, display_order: 3 },
    { id: 'o-old', kind: 'facility', key: 'old', active: false, display_order: 9 },
  );
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: ['food'], optionIds: ['o-old'] }, 'a'), { ok: false, error: 'option_inactive' });
  assert.deepEqual(await setGiftClassification(IDS.gift, { categoryIds: ['shops'], optionIds: ['o-veg'] }, 'a'), { ok: false, error: 'diet_needs_food_category' });
  assert.equal((await setGiftClassification(IDS.gift, { categoryIds: ['food'], optionIds: ['o-two', 'o-din', 'o-veg'] }, 'a')).ok, true);
  assert.deepEqual(db.rows('gift_give_options').map((r) => r.option_id).sort(), ['o-din', 'o-two', 'o-veg']);
  assert.equal((await setGiftClassification(IDS.gift, { categoryIds: ['shops'] }, 'a')).ok, true, 'moving out of Eat & Drink');
  assert.deepEqual(db.rows('gift_give_options').map((r) => r.option_id).sort(), ['o-din', 'o-two'], 'diet dropped, the rest kept');
});
