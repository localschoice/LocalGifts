/**
 * GMC after the "Simplified gift mapping" brief (27 Oct 2026): Gifts are classified only by Admin (categories >= 1, Moments and Interests
 * optional). Pure functions, in-memory candidates. Run: node --test __tests__/gmc.simplified.test.js
 */
import 'dotenv/config'; // lg.give.service.js (eligibility) imports the supabase client at module load
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchGive3, evaluatePreferences, resolveRelevanceLevel, withinBudget, GIVE3_LEVEL } from '../services/lg.give3.service.js';
import { parseGive3Query } from '../controllers/lg.give3.controller.js';

let n = 0;
const gift = (over = {}) => {
  n += 1;
  return {
    gift_id: `g${String(n).padStart(3, '0')}`, business_id: `b${n}`, price_cents: 3000, category: 'cat-eat', categories: new Set(['cat-eat']), gift_type: 'offer',
    attributes: new Set(), occasions: new Set(), momentKeys: new Set(), interestKeys: new Set(), rating: 0, review_count: 0, distance_km: 1,
    business_live: true, gift_live: true, valid_now: true, sellable: true, location_valid: true, matching_complete: true, category_active: true,
    ...over,
  };
};
const S = (...a) => new Set(a);
const ids = (rows) => rows.map((r) => r.gift.gift_id);
const CATS = [{ id: 'cat-shops', sort_order: 1 }, { id: 'cat-eat', sort_order: 2 }, { id: 'cat-exp', sort_order: 3 }];
const CTX = { legacyOccasionIds: S() };
const q = (over = {}) => ({ momentKey: null, preferenceKeys: S(), budget: { minCents: 1, maxCents: null }, ...over });

test('a Gift with only one active category is eligible and takes part with no Moment and no Interest', () => {
  const only = gift();
  const r = matchGive3([only], q(), CTX, CATS);
  assert.deepEqual(ids(r.pool), [only.gift_id]);
  assert.equal(r.level, GIVE3_LEVEL.LOCAL);
});

test('a Gift without an active category is not eligible', () => {
  const none = gift({ matching_complete: false, category_active: false, categories: S() });
  assert.equal(matchGive3([none], q(), CTX, CATS).pool.length, 0);
});

test('a selected Moment needs the Gift to carry it - Gifts without it never pad the list', () => {
  const tagged = gift({ momentKeys: S('birthday') });
  const other = gift({ momentKeys: S('love') });
  const untagged = gift();
  const r = matchGive3([other, untagged, tagged], q({ momentKey: 'birthday' }), CTX, CATS);
  assert.deepEqual(ids(r.pool), [tagged.gift_id]);
  assert.equal(r.level, GIVE3_LEVEL.SUBGOAL);
});

test('broaden is the customer\'s explicit choice: it moves one layer down to every eligible Gift', () => {
  const tagged = gift({ momentKeys: S('birthday') });
  const untagged = gift();
  const strict = matchGive3([tagged, untagged], q({ momentKey: 'birthday' }), CTX, CATS);
  assert.equal(strict.canBroaden, true);
  const broad = matchGive3([tagged, untagged], q({ momentKey: 'birthday' }), CTX, CATS, { broaden: true });
  assert.equal(broad.pool.length, 2);
  assert.equal(broad.broadened, true);
});

test('Everything (no chip) filters nothing; chips are an OR over the Admin-assigned Interests', () => {
  const food = gift({ interestKeys: S('food') });
  const sport = gift({ interestKeys: S('sport') });
  const none = gift();
  assert.equal(evaluatePreferences(none, q()).ok, true);
  assert.equal(evaluatePreferences(food, q({ preferenceKeys: S('food', 'sport') })).ok, true);
  assert.equal(evaluatePreferences(sport, q({ preferenceKeys: S('food', 'sport') })).ok, true);
  assert.equal(evaluatePreferences(none, q({ preferenceKeys: S('food') })).ok, false);
  assert.deepEqual(ids(matchGive3([food, sport, none], q({ preferenceKeys: S('food') }), CTX, CATS).pool), [food.gift_id]);
});

test('tagging a Gift with MORE interests than were selected gives it no ranking advantage', () => {
  const lean = gift({ interestKeys: S('food'), rating: 5, review_count: 10 });
  const loaded = gift({ interestKeys: S('food', 'sport', 'creative', 'relax'), rating: 1, review_count: 1 });
  const r = matchGive3([loaded, lean], q({ preferenceKeys: S('food') }), CTX, CATS);
  assert.deepEqual(ids(r.overallTop3), [lean.gift_id, loaded.gift_id]); // equal relevance -> rating decides
});

test('ranking order: Interest matches, Moment, rating, reviews, distance, stable id', () => {
  const twoInterests = gift({ interestKeys: S('food', 'relax'), momentKeys: S('birthday'), rating: 1 });
  const oneInterest = gift({ interestKeys: S('food'), momentKeys: S('birthday'), rating: 5, review_count: 500 });
  const r = matchGive3([oneInterest, twoInterests], q({ momentKey: 'birthday', preferenceKeys: S('food', 'relax') }), CTX, CATS);
  assert.deepEqual(ids(r.overallTop3), [twoInterests.gift_id, oneInterest.gift_id]);
  const a = gift({ rating: 4, review_count: 10, distance_km: 5 });
  const b = gift({ rating: 4, review_count: 10, distance_km: 2 });
  const c = gift({ rating: 4, review_count: 10, distance_km: 2 });
  assert.deepEqual(ids(matchGive3([a, c, b], q(), CTX, CATS).overallTop3), [b.gift_id, c.gift_id, a.gift_id]);
});

test('Best Match only for a unique relevance winner; otherwise none (UI shows "Good options")', () => {
  const a = gift({ momentKeys: S('birthday'), interestKeys: S('food') });
  const b = gift({ momentKeys: S('birthday') });
  const unique = matchGive3([a, b], q({ momentKey: 'birthday' }), CTX, CATS);
  assert.equal(unique.bestMatch, null, 'equal relevance (interests were not selected) -> no label');
  const uniqueWinner = matchGive3([a, b], q({ momentKey: 'birthday', preferenceKeys: S('food') }), CTX, CATS);
  assert.equal(uniqueWinner.bestMatch?.gift.gift_id, a.gift_id);
});

test('budget is the only mandatory preference and uses exact integer cents (EUR 25.00 / 25.01 boundary)', () => {
  assert.equal(withinBudget(2500, { minCents: 1, maxCents: 2500 }), true);
  assert.equal(withinBudget(2501, { minCents: 1, maxCents: 2500 }), false);
  assert.equal(withinBudget(2501, { minCents: 2501, maxCents: 5000 }), true);
  assert.equal(withinBudget(0, { minCents: 1, maxCents: null }), false);
});

test('at most 3 Gifts per list; at most one separate over-budget suggestion (within EUR 20 above a finite maximum); never inside the Top 3', () => {
  const pool = [1, 2, 3, 4, 5].map((i) => gift({ price_cents: 1000 + i, rating: 5 - i / 10 }));
  const over = gift({ price_cents: 3500 });
  const tooFar = gift({ price_cents: 9000 });
  const r = matchGive3([...pool, over, tooFar], q({ budget: { minCents: 1, maxCents: 2000 } }), CTX, CATS);
  assert.equal(r.overallTop3.length, 3);
  assert.equal(r.aboveBudget?.gift.gift_id, over.gift_id);
  assert.ok(!ids(r.overallTop3).includes(over.gift_id));
  assert.equal(matchGive3([over], q({ budget: { minCents: 1, maxCents: null } }), CTX, CATS).aboveBudget, null, 'no ceiling -> no over-budget suggestion');
});

test('one Top 3 per category: a Gift with several categories appears under each of them', () => {
  const both = gift({ categories: S('cat-eat', 'cat-exp'), category: 'cat-eat' });
  const eatOnly = gift({ categories: S('cat-eat') });
  const r = matchGive3([both, eatOnly], q(), CTX, CATS);
  const by = Object.fromEntries(r.top3ByCategory.map((c) => [c.category_id, ids(c.results)]));
  assert.deepEqual(by['cat-exp'], [both.gift_id]);
  assert.ok(by['cat-eat'].includes(both.gift_id) && by['cat-eat'].includes(eatOnly.gift_id));
  assert.deepEqual(by['cat-shops'], []);
});

test('hard eligibility still applies: a paused / not-live Gift never takes part', () => {
  const paused = gift({ gift_live: false });
  const closed = gift({ business_live: false });
  assert.equal(matchGive3([paused, closed], q(), CTX, CATS).pool.length, 0);
});

test('no manual boost exists: two Gifts with identical data rank by rating, then id only', () => {
  const a = gift({ rating: 3 }); const b = gift({ rating: 3 });
  assert.deepEqual(ids(matchGive3([b, a], q(), CTX, CATS).overallTop3), [a.gift_id, b.gift_id].sort());
});

test('the old Give 2.0 query parameters are accepted and ignored (no second mapping to match them against)', () => {
  const TAX = { moments: [{ key: 'birthday' }], preferences: [{ key: 'food', is_all: false }], relationships: [], occasions: [], participant_options: [] };
  const parsed = parseGive3Query({ budget_min_cents: '1', goal: 'love', subgoal: 'x', wishes: '0101,0102', vibe: 'cosy', cuisine: 'italian' }, TAX);
  assert.ok(parsed.query, JSON.stringify(parsed));
  assert.equal(parsed.query.wishCodes, undefined);
  assert.equal(resolveRelevanceLevel(parsed.query).level, GIVE3_LEVEL.LOCAL);
});

test('request validation: known Moment and Interests only, "all" is dropped, budget mandatory', () => {
  const TAX = { moments: [{ key: 'birthday' }], preferences: [{ key: 'all', is_all: true }, { key: 'food', is_all: false }], relationships: [], occasions: [], participant_options: [] };
  const ok = parseGive3Query({ moment: 'birthday', preferences: 'all,food', budget_min_cents: '1' }, TAX);
  assert.deepEqual([...ok.query.preferenceKeys], ['food']);
  assert.equal(parseGive3Query({ moment: 'nope', budget_min_cents: '1' }, TAX).error.code, 'unknown_moment');
  assert.equal(parseGive3Query({ preferences: 'nope', budget_min_cents: '1' }, TAX).error.code, 'unknown_preference');
  assert.equal(parseGive3Query({ moment: 'birthday' }, TAX).error.code, 'budget_required');
});
