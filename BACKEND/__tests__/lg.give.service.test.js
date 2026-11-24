/**
 * __tests__/lg.give.service.test.js
 *
 * Give (track 01) — TASK 2 acceptance evidence: a 1:1 port of every one of
 * `test_functional_logic.py`'s 30 test cases, against the real JS engine in
 * `services/lg.give.service.js`. Test names mirror the Python file's names
 * (snake_case, unchanged) so a reviewer can map them directly.
 *
 * Uses Node's built-in test runner (`node --test`) — this repo has no
 * existing unit-test framework/convention (no jest/mocha, no prior
 * `__tests__` directory) to match, and `node:test` needs no new dependency.
 * Run: `node --test __tests__/lg.give.service.test.js`
 *
 * These tests exercise the PURE functions only (no DB) — the exact same
 * layer the Python reference itself tests, via in-memory objects shaped
 * like the real candidate-row output of `fetchGiveCandidateGifts()`
 * (plain objects with `Set`s for preferences/occasions instead of
 * `frozenset`s). `fetchGiveCandidateGifts()`/`getInventoryVersion()`
 * themselves (the real DB-reading half of this task) are not re-tested
 * here — there is no reference-logic equivalent for them to port a test
 * from, and this task's own verification section only requires the 30
 * ported cases; see the task completion report for how those were
 * separately sanity-checked against live data.
 */

import 'dotenv/config'; // services/lg.give.service.js imports config/supabaseAdmin.js, which
// process.exit(1)s if SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY aren't loaded —
// this file only exercises the pure functions below (no DB calls happen in
// these 30 tests), but the module-level import chain still needs env vars
// present just to load without crashing. Same reasoning every scripts/smoke-test-*.js
// file already has for its own `import 'dotenv/config'`.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  activateNearMe,
  isWithinBudget,
  eligibilityReasons,
  isHardEligible,
  resolveResultState,
  rankedInBudget,
  topResults,
  resultLabel,
  closestRelevantOverBudget,
  resultCacheKey,
} from '../services/lg.give.service.js';
import {
  GIVE_ROUTE,
  GIVE_BUDGET,
  GIVE_RESULT_STATE,
  GIVE_RESULT_LABEL,
  GIVE_PERMISSION,
} from '../constants/give.js';

// ─── Fixtures — mirrors test_functional_logic.py's gift()/Query() helpers ──

function gift(giftId, overrides = {}) {
  const base = {
    gift_id: giftId,
    business_id: 'anne-max',
    price_cents: 4200,
    category: 'food',
    preferences: new Set(['dining', 'drinks']),
    occasions: new Set(['birthday']),
    rating: 4.8,
    review_count: 128,
    distance_km: 1.2,
    business_live: true,
    gift_live: true,
    valid_now: true,
    sellable: true,
    location_valid: true,
    matching_complete: true,
    category_active: true,
  };
  return { ...base, ...overrides };
}

function query(route, budget, overrides = {}) {
  return {
    route,
    budget,
    active_location_id: 'haarlem',
    radius_km: 25,
    selected_place_id: null,
    category: null,
    preferences: new Set(),
    occasion: null,
    ...overrides,
  };
}

// ─── activate_near_me ───────────────────────────────────────────────────────

test('test_near_me_requires_successful_permission', () => {
  assert.equal(activateNearMe('Haarlem', GIVE_PERMISSION.DENIED), 'Haarlem');
  assert.equal(activateNearMe('Haarlem', GIVE_PERMISSION.UNAVAILABLE), 'Haarlem');
  assert.equal(activateNearMe('Haarlem', GIVE_PERMISSION.GRANTED), 'Near me');
});

test('test_missing_location_uses_safe_fallback', () => {
  assert.equal(activateNearMe(null, GIVE_PERMISSION.DENIED), 'Haarlem');
});

test('test_permission_without_usable_location_keeps_current', () => {
  assert.equal(activateNearMe('Haarlem', GIVE_PERMISSION.GRANTED, null), 'Haarlem');
});

// ─── Location / eligibility ─────────────────────────────────────────────────

test('test_selected_place_may_be_outside_radius', () => {
  const q = query(GIVE_ROUTE.PLACE, GIVE_BUDGET.FROM_25_TO_50, {
    radius_km: 2,
    selected_place_id: 'anne-max',
  });
  const results = topResults([gift('outside', { distance_km: 40 })], q);
  assert.equal(results[0].gift_id, 'outside');
});

test('test_wrong_selected_business_is_ineligible', () => {
  const q = query(GIVE_ROUTE.PLACE, GIVE_BUDGET.FROM_25_TO_50, { selected_place_id: 'anne-max' });
  const reasons = eligibilityReasons(gift('wrong', { business_id: 'other-business' }), q);
  assert.ok(reasons.includes('WRONG_BUSINESS'));
});

test('test_non_live_or_unsellable_gifts_never_rank', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const gifts = [
    gift('good'),
    gift('business-draft', { business_live: false }),
    gift('gift-draft', { gift_live: false }),
    gift('expired', { valid_now: false }),
    gift('closed', { sellable: false }),
  ];
  assert.deepEqual(rankedInBudget(gifts, q).map((g) => g.gift_id), ['good']);
});

test('test_invalid_location_never_ranks', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  assert.deepEqual(topResults([gift('bad', { location_valid: false })], q), []);
});

test('test_incomplete_matching_data_never_ranks', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  assert.deepEqual(topResults([gift('bad', { matching_complete: false })], q), []);
});

test('test_inactive_category_never_ranks', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  assert.deepEqual(topResults([gift('bad', { category_active: false })], q), []);
});

test('test_outside_radius_never_ranks_for_category', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food', radius_km: 5 });
  assert.deepEqual(topResults([gift('far', { distance_km: 5.1 })], q), []);
});

test('test_zero_or_negative_price_is_not_eligible', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.ANY, { category: 'food' });
  assert.deepEqual(topResults([gift('zero', { price_cents: 0 })], q), []);
  assert.deepEqual(topResults([gift('negative', { price_cents: -1 })], q), []);
});

// ─── Budget ─────────────────────────────────────────────────────────────────

test('test_budget_boundaries_are_explicit', () => {
  assert.ok(isWithinBudget(2500, GIVE_BUDGET.UP_TO_25));
  assert.ok(isWithinBudget(2500, GIVE_BUDGET.FROM_25_TO_50));
  assert.ok(isWithinBudget(5000, GIVE_BUDGET.FROM_25_TO_50));
  assert.ok(isWithinBudget(5000, GIVE_BUDGET.FROM_50_TO_100));
  assert.ok(isWithinBudget(10000, GIVE_BUDGET.FROM_50_TO_100));
  assert.ok(isWithinBudget(10000, GIVE_BUDGET.FROM_100));
});

test('test_over_budget_never_enters_in_budget_results', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const ranked = rankedInBudget([gift('ok'), gift('over', { price_cents: 5600 })], q);
  assert.deepEqual(ranked.map((g) => g.gift_id), ['ok']);
});

// ─── Tiers ──────────────────────────────────────────────────────────────────

test('test_exact_preferences_resolve_to_primary_results', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'drinks']),
  });
  assert.equal(resolveResultState([gift('exact')], q), GIVE_RESULT_STATE.PREFERENCES);
});

test('test_no_preferences_uses_exact_category', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  assert.equal(resolveResultState([gift('exact')], q), GIVE_RESULT_STATE.PREFERENCES);
});

test('test_incomplete_preferences_resolve_to_partial', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'tasting']),
  });
  assert.equal(resolveResultState([gift('partial')], q), GIVE_RESULT_STATE.PARTIAL);
});

test('test_complete_tier_is_not_filled_with_partial_matches', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'drinks']),
  });
  const exact = gift('exact');
  const partial = gift('partial', { preferences: new Set(['dining']) });
  assert.deepEqual(topResults([partial, exact], q).map((g) => g.gift_id), ['exact']);
});

test('test_category_route_never_fills_from_another_category', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const other = gift('other', { category: 'wellness', rating: 5.0 });
  assert.deepEqual(topResults([other], q), []);
  assert.equal(resolveResultState([other], q), GIVE_RESULT_STATE.NO_STRONG_MATCH);
});

test('test_chosen_place_without_in_budget_gift_resolves_to_no_budget', () => {
  const q = query(GIVE_ROUTE.PLACE, GIVE_BUDGET.FROM_25_TO_50, { selected_place_id: 'anne-max' });
  assert.equal(resolveResultState([gift('over', { price_cents: 5500 })], q), GIVE_RESULT_STATE.NO_BUDGET);
});

test('test_unsure_without_candidates_resolves_to_no_strong_match', () => {
  const q = query(GIVE_ROUTE.UNSURE, GIVE_BUDGET.FROM_25_TO_50);
  assert.equal(resolveResultState([], q), GIVE_RESULT_STATE.NO_STRONG_MATCH);
});

test('test_unsure_results_prefer_category_and_business_diversity', () => {
  const q = query(GIVE_ROUTE.UNSURE, GIVE_BUDGET.FROM_25_TO_50);
  const gifts = [
    gift('a', { rating: 5.0 }),
    gift('b', { rating: 4.9 }),
    gift('c', { business_id: 'bloom', category: 'wellness', rating: 4.8 }),
  ];
  assert.deepEqual(topResults(gifts, q, 2).map((g) => g.gift_id), ['a', 'c']);
});

test('test_tie_break_is_stable_by_gift_id', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const ranked = rankedInBudget([gift('b'), gift('a')], q);
  assert.deepEqual(ranked.map((g) => g.gift_id), ['a', 'b']);
});

test('test_top_three_is_a_maximum_not_a_quota', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  assert.equal(topResults([gift('only')], q).length, 1);
});

// ─── Best match / Good options ──────────────────────────────────────────────

test('test_user_relevance_tie_uses_good_options_label', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const results = topResults([gift('a'), gift('b')], q);
  assert.equal(resultLabel(results, q), GIVE_RESULT_LABEL.GOOD_OPTIONS);
});

test('test_unique_user_relevance_leader_uses_best_match_label', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'tasting']),
  });
  const strong = gift('strong', { preferences: new Set(['dining']) });
  const weak = gift('weak', { preferences: new Set() });
  const results = topResults([weak, strong], q);
  assert.equal(resultLabel(results, q), GIVE_RESULT_LABEL.BEST_MATCH);
});

test('test_unsure_route_never_claims_best_match', () => {
  const q = query(GIVE_ROUTE.UNSURE, GIVE_BUDGET.FROM_25_TO_50);
  const results = topResults([gift('only')], q);
  assert.equal(resultLabel(results, q), GIVE_RESULT_LABEL.GOOD_OPTIONS);
});

// ─── Over-budget recovery ───────────────────────────────────────────────────

test('test_closest_over_budget_stays_separate', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, { category: 'food' });
  const candidate = closestRelevantOverBudget(
    [gift('far', { price_cents: 6400 }), gift('closest', { price_cents: 5500 })],
    q
  );
  assert.equal(candidate.gift_id, 'closest');
  assert.deepEqual(topResults([candidate], q), []);
});

test('test_over_budget_prefers_complete_preference_tier', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'tasting']),
  });
  const closerPartial = gift('partial', { price_cents: 5100, preferences: new Set(['dining']) });
  const complete = gift('complete', { price_cents: 5600, preferences: new Set(['dining', 'tasting']) });
  const candidate = closestRelevantOverBudget([closerPartial, complete], q);
  assert.equal(candidate.gift_id, 'complete');
});

test('test_no_over_budget_recovery_for_unbounded_budgets', () => {
  assert.equal(
    closestRelevantOverBudget([gift('x', { price_cents: 20000 })], query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.ANY, { category: 'food' })),
    null
  );
  assert.equal(
    closestRelevantOverBudget([gift('x', { price_cents: 20000 })], query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_100, { category: 'food' })),
    null
  );
});

// ─── Cache key ──────────────────────────────────────────────────────────────

test('test_cache_key_tracks_query_and_data_versions', () => {
  const q = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['drinks', 'dining']),
  });
  const same = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining', 'drinks']),
  });
  const changed = query(GIVE_ROUTE.CATEGORY, GIVE_BUDGET.FROM_25_TO_50, {
    category: 'food',
    preferences: new Set(['dining']),
  });

  const key = resultCacheKey(q, 'inventory-v1', 'taxonomy-v1', 'location-v1');
  assert.equal(key, resultCacheKey(same, 'inventory-v1', 'taxonomy-v1', 'location-v1'));
  assert.notEqual(key, resultCacheKey(changed, 'inventory-v1', 'taxonomy-v1', 'location-v1'));
  assert.notEqual(key, resultCacheKey(q, 'inventory-v2', 'taxonomy-v1', 'location-v1'));
  assert.notEqual(key, resultCacheKey(q, 'inventory-v1', 'taxonomy-v2', 'location-v1'));
  assert.notEqual(key, resultCacheKey(q, 'inventory-v1', 'taxonomy-v1', 'location-v2'));
});
