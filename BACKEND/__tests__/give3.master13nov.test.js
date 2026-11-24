/**
 * ONE MASTER 13 Nov 2026 §03/§05 matching rules: "Samen genieten" needs verified suitability for two; the single above-budget alternative
 * comes from the same relevance tier as the Top 3 and is the nearest price above the ceiling; none for an unlimited budget.
 * Run: node --test --experimental-test-module-mocks __tests__/give3.master13nov.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/voucherHarness.js';

const { emptyStep2 } = await import('../services/lg.give3.step2.service.js');
const { matchGive3, isTogetherGift } = await import('../services/lg.give3.service.js');
const base = { business_live: true, gift_live: true, valid_now: true, sellable: true, location_valid: true, matching_complete: true, category_active: true, categories: new Set(['c']), category: 'c', momentKeys: new Set(), distance_km: 1, rating: 0, review_count: 0 };
const gift = (id, price, { interests = [], tags = [], type = 'offer' } = {}) => ({ ...base, gift_id: id, business_id: `b-${id}`, gift_type: type, price_cents: price, interestKeys: new Set(interests), optionTags: new Set(tags) });
const run = (cands, { prefs = [], budget = { minCents: 1, maxCents: null } } = {}) => matchGive3(cands, { preferenceKeys: new Set(prefs), budget, radius_km: 50, step2: emptyStep2() }, { legacyOccasionIds: new Set() }, []);

test('Samen genieten: only Gifts with the Admin-confirmed "Voor twee" option, tagged or not', () => {
  const r = run([
    gift('tagged-two', 3000, { interests: ['together'], tags: ['who:for_two'] }),
    gift('tagged-only', 3000, { interests: ['together'] }),
    gift('two-untagged', 3000, { tags: ['who:for_two'] }),
    gift('neither', 3000),
  ], { prefs: ['together'] });
  assert.deepEqual(r.pool.map((x) => x.gift.gift_id).sort(), ['tagged-two', 'two-untagged']);
  assert.equal(isTogetherGift(gift('x', 1, { tags: ['who:for_group'] })), false);
});

test('over budget: one candidate, same relevance tier as the Top 3, nearest price above the ceiling', () => {
  const r = run([
    gift('in-food', 2400, { interests: ['food'] }),
    gift('over-food-near', 2700, { interests: ['food'] }),
    gift('over-food-far', 2900, { interests: ['food'] }), // same tier, but a bigger overrun
    gift('over-none', 2600, { interests: ['food'] }),
  ], { prefs: ['food'], budget: { minCents: 1, maxCents: 2500 } });
  assert.deepEqual(r.overallTop3.map((x) => x.gift.gift_id), ['in-food']);
  assert.equal(r.aboveBudget?.gift.gift_id, 'over-none', 'same tier as the Top 3 and nearest price (2600 < 2700)');
});

test('no over-budget exception for an unlimited budget (Alles / €100+)', () => {
  const r = run([gift('a', 99999)], { budget: { minCents: 10001, maxCents: null } });
  assert.equal(r.aboveBudget, null);
});
