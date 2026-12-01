/**
 * services/lg.give.service.js
 *
 * Give (new Implementation-Ready Pack, track 01) — TASK 2: eligibility +
 * ranking engine, backend only. No public route yet (TASK 3).
 *
 * This is a faithful port of the reference module
 * `01_GIVE_USER_FLOW/03_IMPLEMENTATION/functional_logic.py`'s externally
 * observable behavior — every function below has a 1:1 (or documented
 * near-1:1) counterpart there, and every one of its 30
 * `test_functional_logic.py` cases has a matching case in
 * `__tests__/lg.give.service.test.js`. Where JS idiom differs from the
 * Python dataclass/frozenset/tuple style, the *behavior* is unchanged —
 * called out inline where it matters:
 *   - `Gift.preferences`/`Gift.occasions` (Python `frozenset[str]`) are
 *     plain JS `Set`s here.
 *   - Python's `_rank_key`/cache-key tuples (compared/hashed structurally)
 *     become plain arrays here, compared with `compareRankKeys()` below
 *     (lexicographic, same semantics as Python tuple `<`) and — for the
 *     cache key specifically — serialized to a JSON string (see
 *     `resultCacheKey()`'s own comment) since JS has no native tuple
 *     equality/hashing.
 *
 * ── The "Gift" row this engine operates on ──
 * A plain object shaped like the reference `Gift` dataclass, assembled by
 * `fetchGiveCandidateGifts()` below from real tables (gifts, locations,
 * gift_give_category/preferences/occasions, give_taxonomy_items, plus
 * rating aggregates and distance) — see this task's own
 * CURRENT_TASK_PROMPT.md "What 'Gift' means for this engine" table for the
 * exact field-by-field mapping this function implements.
 *
 * ── Why fetchGiveCandidateGifts() is NEW code, not a call into
 * lg.public.service.js:fetchDiscoverableGiftRows() ──
 * fetchDiscoverableGiftRows() filters at the DB level to `status =
 * 'published'` and an unexpired `end_date` — by design, since Discover only
 * ever shows purchasable gifts. Give's `eligibilityReasons()` needs the
 * OPPOSITE: it must see a gift whose business/gift/validity/sellability is
 * NOT met, so it can return `BUSINESS_NOT_LIVE`/`GIFT_NOT_LIVE`/
 * `OUTSIDE_VALIDITY`/`NOT_SELLABLE` as real, reachable reason codes (spec
 * §4's own reason-code table, and the Admin Match Preview + Inspector
 * view's whole reason for existing — track 02's later Gift Detail + Give
 * Settings screen shows "exact ineligibility reasons", not just a pass/fail
 * bit). Pre-filtering those rows out at the DB query would make those
 * reason codes permanently unreachable. Give also needs the taxonomy join
 * (category/preference/occasion) that Discover's row shape has no concept
 * of at all. Reusing `fetchDiscoverableGiftRows()` and then trying to
 * "un-filter" it would be more convoluted than this small, independent
 * query — hence a new function, sharing only the rating-aggregate helper
 * (`getRatingAggregatesForGifts`, imported) and the distance helpers
 * (`resolveReferencePoint`/`withDistance`, imported) that generalize
 * cleanly across both.
 */

import { enabledValueCents, amountPriceCents, hasNoSellableAmounts } from '../lib/giftAmounts.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { isPartnerNotLive } from '../lib/availability.js';
import { resolveReferencePoint, withDistance, getRatingAggregatesForGifts } from './lg.public.service.js';
import {
  GIVE_ROUTE,
  GIVE_BUDGET,
  GIVE_RESULT_STATE,
  GIVE_RESULT_LABEL,
  GIVE_PERMISSION,
  GIVE_ELIGIBILITY_REASON,
  GIVE_OVER_BUDGET_CEILING_CENTS,
} from '../constants/give.js';

const now = () => new Date().toISOString();

// ─── Near me (spec §2 / contract locationContract) ─────────────────────────
// Pure — no DB. Ported from activate_near_me().

export function activateNearMe(currentLocation, permission, resolvedNearMe = 'Near me') {
  const current = currentLocation || 'Haarlem';
  if (permission === GIVE_PERMISSION.GRANTED && resolvedNearMe) return resolvedNearMe;
  return current;
}

// ─── Budget (spec §5 / contract budgetContract) ────────────────────────────
// Ported from is_within_budget(). Boundary amounts are intentionally
// inclusive on BOTH adjacent bands (spec §5: "no price is lost at EUR 25,
// EUR 50 or EUR 100").

export function isWithinBudget(priceCents, budget) {
  switch (budget) {
    case GIVE_BUDGET.ANY:
      return true;
    case GIVE_BUDGET.UP_TO_25:
      return priceCents <= 2500;
    case GIVE_BUDGET.FROM_25_TO_50:
      return priceCents >= 2500 && priceCents <= 5000;
    case GIVE_BUDGET.FROM_50_TO_100:
      return priceCents >= 5000 && priceCents <= 10000;
    case GIVE_BUDGET.FROM_100:
      return priceCents >= 10000;
    default:
      throw new Error(`isWithinBudget: unknown budget "${budget}"`);
  }
}

// ─── Hard eligibility (spec §4 / contract eligibilityContract) ────────────
// Ported from eligibility_reasons()/is_hard_eligible(). Reason order matches
// the Python reference exactly (matters for tests asserting array content,
// though callers should treat this as an unordered reason SET in practice).

export function eligibilityReasons(gift, query) {
  const reasons = [];
  if (!gift.business_live) reasons.push(GIVE_ELIGIBILITY_REASON.BUSINESS_NOT_LIVE);
  if (!gift.gift_live) reasons.push(GIVE_ELIGIBILITY_REASON.GIFT_NOT_LIVE);
  if (!gift.valid_now) reasons.push(GIVE_ELIGIBILITY_REASON.OUTSIDE_VALIDITY);
  if (!gift.sellable) reasons.push(GIVE_ELIGIBILITY_REASON.NOT_SELLABLE);
  // Defense in depth: the `gifts.price_cents > 0` DB CHECK (117_localgifts_core.sql)
  // already blocks a zero/negative price at write time, but the reason code
  // must still exist and be reachable here per this task's own brief.
  if (gift.price_cents <= 0) reasons.push(GIVE_ELIGIBILITY_REASON.INVALID_PRICE);
  if (!gift.location_valid) reasons.push(GIVE_ELIGIBILITY_REASON.INVALID_LOCATION);
  if (!gift.matching_complete) reasons.push(GIVE_ELIGIBILITY_REASON.MATCHING_INCOMPLETE);
  if (!gift.category_active) reasons.push(GIVE_ELIGIBILITY_REASON.INACTIVE_CATEGORY);

  if (query.route === GIVE_ROUTE.PLACE) {
    if (!query.selected_place_id || gift.business_id !== query.selected_place_id) {
      reasons.push(GIVE_ELIGIBILITY_REASON.WRONG_BUSINESS);
    }
  } else if (gift.distance_km > query.radius_km) {
    reasons.push(GIVE_ELIGIBILITY_REASON.OUTSIDE_RADIUS);
  }

  return reasons;
}

export function isHardEligible(gift, query) {
  return eligibilityReasons(gift, query).length === 0;
}

// ─── Ordering (spec §7 / contract rankingContract) ─────────────────────────
// Ported from _rank_key(). Returns a plain array (JS has no tuple type);
// compare with compareRankKeys() below, which implements the same
// lexicographic ordering Python tuples get for free.

function isSubset(subset, superset) {
  for (const item of subset) if (!superset.has(item)) return false;
  return true;
}

function countIntersection(a, b) {
  let count = 0;
  for (const item of a) if (b.has(item)) count += 1;
  return count;
}

// Exported (Give Admin, track 02, TASK 5) — the Match Preview Inspector's
// own "Relevance"/"Ordering" panels need these exact match-signal/rank-key
// values per result. Exported rather than recomputed a second time in the
// admin layer, per spec §7's own hard rule ("must not maintain a separate
// ranking implementation") — the Inspector reads the SAME numbers
// `topResults()`/`rankedInBudget()` below already sort by, not a
// re-derived approximation of them.
export function rankKey(gift, query) {
  const exactPlace = query.route === GIVE_ROUTE.PLACE && gift.business_id === query.selected_place_id ? 1 : 0;
  // Review-doc item 15 ("Give Flow") — `wishHits` ranks right after exact
  // place match: for the new customer flow (route 'unsure' + selected
  // wishes), this is now the PRIMARY relevance signal, since category/
  // preferences are no longer customer-asked (both terms below naturally
  // stay 0 for every request this flow sends, with zero change needed to
  // either term itself).
  const wishHits = countIntersection(query.wishes ?? EMPTY_SET, gift.wishes ?? EMPTY_SET);
  // Review #20 (Gift Attributes 2.0) — attributes the customer picked in
  // Give's optional group controls, compared by the SAME stable ids the Gift
  // was tagged with. A plain match count, never a manual boost: it only
  // refines the order among Gifts the wish/category terms already rank
  // equally, and it is 0 for every request that sends no attributes (so every
  // existing ranking is unchanged).
  const attributeHits = countIntersection(query.attributes ?? EMPTY_SET, gift.attributes ?? EMPTY_SET);
  const exactCategory = Boolean(query.category) && gift.category === query.category ? 1 : 0;
  const preferenceHits = countIntersection(query.preferences ?? EMPTY_SET, gift.preferences ?? EMPTY_SET);
  const occasionMatch = Boolean(query.occasion) && (gift.occasions ?? EMPTY_SET).has(query.occasion) ? 1 : 0;
  return [-exactPlace, -wishHits, -attributeHits, -exactCategory, -preferenceHits, -occasionMatch, -gift.rating, -gift.review_count, gift.distance_km, gift.gift_id];
}

const EMPTY_SET = new Set();

/** Lexicographic comparison of two rank-key arrays — same semantics as Python tuple `<`. */
function compareRankKeys(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

// ─── Tier resolution (spec §6 / contract tierContract) ─────────────────────
// Ported from _hard_in_budget()/_active_tier().

function hardInBudget(gifts, query) {
  return gifts.filter((gift) => isHardEligible(gift, query) && isWithinBudget(gift.price_cents, query.budget));
}

function activeTier(gifts, query) {
  const inBudget = hardInBudget(gifts, query);

  if (query.route === GIVE_ROUTE.PLACE) {
    return { state: inBudget.length ? GIVE_RESULT_STATE.CHOSEN_PLACE : GIVE_RESULT_STATE.NO_BUDGET, tier: inBudget };
  }

  if (query.route === GIVE_ROUTE.UNSURE) {
    // Review-doc item 15 — "With multiple customer wishes, a Gift must
    // match at least one" (a real hard filter, not just a ranking boost)
    // vs. "Gifts without assigned wishes remain visible... when the wish
    // question is skipped". `query.wishes` empty/absent (the skip case)
    // means no filtering at all — identical to today's behavior.
    const hasWishes = query.wishes && query.wishes.size > 0;
    const wishFiltered = hasWishes
      ? inBudget.filter((gift) => countIntersection(query.wishes, gift.wishes ?? EMPTY_SET) > 0)
      : inBudget;
    return { state: wishFiltered.length ? GIVE_RESULT_STATE.BROAD : GIVE_RESULT_STATE.NO_STRONG_MATCH, tier: wishFiltered };
  }

  // CATEGORY route
  if (!query.category) return { state: GIVE_RESULT_STATE.NO_STRONG_MATCH, tier: [] };

  const categoryMatches = inBudget.filter((gift) => gift.category === query.category);
  if (!categoryMatches.length) return { state: GIVE_RESULT_STATE.NO_STRONG_MATCH, tier: [] };

  if (!query.preferences || query.preferences.size === 0) {
    return { state: GIVE_RESULT_STATE.PREFERENCES, tier: categoryMatches };
  }

  const complete = categoryMatches.filter((gift) => isSubset(query.preferences, gift.preferences ?? EMPTY_SET));
  if (complete.length) return { state: GIVE_RESULT_STATE.PREFERENCES, tier: complete };
  return { state: GIVE_RESULT_STATE.PARTIAL, tier: categoryMatches };
}

export function resolveResultState(gifts, query) {
  return activeTier(gifts, query).state;
}

export function rankedInBudget(gifts, query) {
  const { tier } = activeTier(gifts, query);
  return [...tier].sort((a, b) => compareRankKeys(rankKey(a, query), rankKey(b, query)));
}

// ─── Unsure-route diversity (spec §7's own "unsure route" note) ───────────
// Ported from _diverse_prefix() — 3-pass predicate widening, exactly as the
// reference: (1) distinct category AND business, (2) distinct business
// only, (3) anything left, stopping as soon as `limit` is reached.

function diversePrefix(ranked, limit) {
  const selected = [];
  const remaining = [...ranked];
  const usedCategories = new Set();
  const usedBusinesses = new Set();

  const predicates = [
    (g) => !usedCategories.has(g.category) && !usedBusinesses.has(g.business_id),
    (g) => !usedBusinesses.has(g.business_id),
    () => true,
  ];

  for (const predicate of predicates) {
    let index = 0;
    while (index < remaining.length && selected.length < limit) {
      const g = remaining[index];
      if (predicate(g)) {
        selected.push(g);
        usedCategories.add(g.category);
        usedBusinesses.add(g.business_id);
        remaining.splice(index, 1);
      } else {
        index += 1;
      }
    }
    if (selected.length >= limit) break;
  }
  return selected;
}

export function topResults(gifts, query, limit = 3) {
  const safeLimit = Math.max(0, limit);
  const ranked = rankedInBudget(gifts, query);
  if (query.route === GIVE_ROUTE.UNSURE) return diversePrefix(ranked, safeLimit);
  return ranked.slice(0, safeLimit);
}

// ─── Results grouped by category (UXUI pack §3B, "Give Matching & Results") ─
// A second, genuinely different result shape from topResults() above — one
// ranked sub-list PER active category, not one flat cross-category list —
// so it's a new function rather than a flag on the existing one. Reuses
// every real primitive the flat path already has and already tests
// (hardInBudget, the wish-match filter `activeTier()` applies for the
// UNSURE route, rankKey/compareRankKeys, computeResultLabel) — no second
// eligibility/ranking/tiering implementation.
//
// Rules implemented (§3B, numbered 1-8 in the pack):
//  1 Eligibility first        → hardInBudget() (existing gate, unchanged)
//  2 No category question     → caller never sets query.category; this
//                                groups by whichever category each gift
//                                already carries, it never filters to one
//  3 Results grouped by category → one group per category with ≥1 result;
//                                a category with zero strong matches is
//                                omitted, never a padded/empty section
//  4 Up to 3 strong Gifts per category → `limitPerCategory` (default 3)
//  5 Deterministic ranking    → rankKey()/compareRankKeys() (unchanged,
//                                already wishHits → occasionMatch → rating
//                                → review_count → distance → gift_id for
//                                every query this new flow sends, since it
//                                never sets query.category/selected_place_id)
//  6 Best match only if unique → groupResultLabel() below, per group
//  7 Over-budget stays separate → caller's own closestRelevantOverBudget()
//                                call, untouched, never folded into a group
//  8 Money + no manual bypass → integer cents throughout (existing), no
//                                Featured/boost/manual-reorder concept added
export function topResultsByCategory(gifts, query, limitPerCategory = 3) {
  const inBudget = hardInBudget(gifts, query);
  const hasWishes = query.wishes && query.wishes.size > 0;
  // Same "must match at least one selected wish" hard filter activeTier()
  // already applies for the UNSURE route — reused by value, not re-derived.
  const wishFiltered = hasWishes
    ? inBudget.filter((gift) => countIntersection(query.wishes, gift.wishes ?? EMPTY_SET) > 0)
    : inBudget;

  const byCategory = new Map();
  for (const gift of wishFiltered) {
    if (!gift.category) continue; // matching_complete is already a hard-eligibility gate; defensive only
    if (!byCategory.has(gift.category)) byCategory.set(gift.category, []);
    byCategory.get(gift.category).push(gift);
  }

  const groups = [];
  for (const [categoryId, giftsInCategory] of byCategory) {
    const ranked = [...giftsInCategory].sort((a, b) => compareRankKeys(rankKey(a, query), rankKey(b, query)));
    const results = ranked.slice(0, Math.max(0, limitPerCategory));
    if (results.length) groups.push({ category_id: categoryId, results, label: computeResultLabel(results, query, groupRelevanceSignature) });
  }
  return groups;
}

// ─── Best match / Good options (spec §1's "Results" + rankingContract) ────
// Ported from _user_relevance_signature()/result_label().

// Exported for the same reason as rankKey() above — the Inspector's
// "Relevance" panel (exact business/category match, preference hit count,
// occasion match) IS this signature, not a re-derived approximation of it.
export function userRelevanceSignature(gift, query) {
  return [
    query.route === GIVE_ROUTE.PLACE && gift.business_id === query.selected_place_id ? 1 : 0,
    Boolean(query.category) && gift.category === query.category ? 1 : 0,
    countIntersection(query.preferences ?? EMPTY_SET, gift.preferences ?? EMPTY_SET),
    Boolean(query.occasion) && (gift.occasions ?? EMPTY_SET).has(query.occasion) ? 1 : 0,
    countIntersection(query.attributes ?? EMPTY_SET, gift.attributes ?? EMPTY_SET),
  ];
}

// Shared tie check by `resultLabel()` (flat CATEGORY route) and
// `topResultsByCategory()` below (UXUI pack §3B rule 6: "Only use Best
// match when one Gift is uniquely strongest in its category/result group.
// Ties use Good options.") — takes the signature function as a parameter
// rather than hardcoding `userRelevanceSignature` (see that function's own
// comment on why it isn't reusable here unchanged).
function computeResultLabel(results, query, signatureFn) {
  if (results.length === 0) return GIVE_RESULT_LABEL.GOOD_OPTIONS;
  if (results.length === 1) return GIVE_RESULT_LABEL.BEST_MATCH;
  const first = signatureFn(results[0], query);
  const second = signatureFn(results[1], query);
  const tied = first.every((v, i) => v === second[i]);
  return tied ? GIVE_RESULT_LABEL.GOOD_OPTIONS : GIVE_RESULT_LABEL.BEST_MATCH;
}

export function resultLabel(results, query) {
  if (query.route !== GIVE_ROUTE.CATEGORY || results.length === 0) return GIVE_RESULT_LABEL.GOOD_OPTIONS;
  return computeResultLabel(results, query, userRelevanceSignature);
}

// Real finding (caught by this function's own test fixture, not assumed):
// `userRelevanceSignature` above is exact-place/exact-category/preference-
// hit/occasion-match only — every one of those terms is always 0 for this
// flow's query shape (it never sets category/selected_place_id/preferences,
// per rule 2 "no category question"), so reusing it here would make EVERY
// group register as "tied" regardless of real rating/wish-match
// differences — "uniquely strongest" would never fire. This signature uses
// the terms that actually vary for this flow instead: wish-hit count,
// occasion match, rating, review count — the same relevance signals
// `rankKey()` above ranks by, minus the pure tie-breakers (distance, id).
function groupRelevanceSignature(gift, query) {
  return [
    countIntersection(query.wishes ?? EMPTY_SET, gift.wishes ?? EMPTY_SET),
    countIntersection(query.attributes ?? EMPTY_SET, gift.attributes ?? EMPTY_SET),
    Boolean(query.occasion) && (gift.occasions ?? EMPTY_SET).has(query.occasion) ? 1 : 0,
    gift.rating,
    gift.review_count,
  ];
}

// ─── Over-budget recovery (spec §8 / contract overBudgetContract) ─────────
// Ported from closest_relevant_over_budget().

export function closestRelevantOverBudget(gifts, query) {
  const ceiling = GIVE_OVER_BUDGET_CEILING_CENTS[query.budget];
  if (ceiling == null) return null;

  let candidates = gifts.filter((gift) => isHardEligible(gift, query) && gift.price_cents > ceiling);

  if (query.route === GIVE_ROUTE.CATEGORY) {
    candidates = candidates.filter((gift) => gift.category === query.category);
    if (query.preferences && query.preferences.size > 0) {
      const complete = candidates.filter((gift) => isSubset(query.preferences, gift.preferences ?? EMPTY_SET));
      if (complete.length) candidates = complete;
    }
  }

  if (!candidates.length) return null;

  let best = null;
  let bestKey = null;
  for (const gift of candidates) {
    const key = [gift.price_cents - ceiling, ...rankKey(gift, query)];
    if (!best || compareRankKeys(key, bestKey) < 0) {
      best = gift;
      bestKey = key;
    }
  }
  return best;
}

// ─── State/refresh (spec §9 / contract persistenceContract) ──────────────
// Ported from result_cache_key(). Python returns a tuple (hashable/comparable
// natively); JS has no equivalent, so this returns a JSON string — two
// calls with the same logical inputs (including preference-set ORDER,
// normalized via .sort()) produce byte-identical strings, which is all a
// cache key needs (string equality / use-as-a-Map-key), matching the
// reference test's own use (`assertEqual`/`assertNotEqual` on the key).

export function resultCacheKey(query, inventoryVersion, taxonomyVersion, locationVersion) {
  return JSON.stringify([
    query.route,
    query.budget,
    query.active_location_id ?? null,
    query.radius_km ?? null,
    query.selected_place_id ?? null,
    query.category ?? null,
    [...(query.preferences ?? EMPTY_SET)].sort(),
    query.occasion ?? null,
    [...(query.wishes ?? EMPTY_SET)].sort(),
    [...(query.attributes ?? EMPTY_SET)].sort(),
    inventoryVersion,
    taxonomyVersion,
    locationVersion,
  ]);
}

/**
 * The query's own location identity — NOT stored data, a per-request
 * derived value (unlike inventoryVersion/taxonomyVersion, which are
 * computed from table contents). Changes whenever the ACTIVE location
 * context the customer is querying from changes — either their resolved
 * coordinates (Near me / a manual pin) or, absent those, the named
 * fallback location id — combined with the active radius, since a radius
 * change must also invalidate the cached result set (persistenceContract:
 * "locationOrRadiusChanges"). Documented design call per this task's brief
 * ("your call, document it").
 */
export function getLocationVersion(query) {
  const radiusPart = query.radius_km ?? 'none';
  if (query.lat != null && query.lng != null) {
    return `coords:${query.lat},${query.lng}:${radiusPart}`;
  }
  return `place:${query.active_location_id ?? 'haarlem'}:${radiusPart}`;
}

// ─── inventoryVersion — real data, computed live (see TASK 1's taxonomyVersion for the same pattern) ───

function maxTimestampMs(rows, field) {
  let max = 0;
  for (const row of rows) {
    const ts = new Date(row[field]).getTime();
    if (Number.isFinite(ts) && ts > max) max = ts;
  }
  return max;
}

/**
 * `inventoryVersion` — changes whenever Give-relevant Gift data changes:
 * a Gift's own row (`gifts.updated_at`, already trigger-maintained since
 * 117_localgifts_core.sql) OR its Give taxonomy mapping (the three
 * `gift_give_*` join tables, migration 138 added `created_at` to each).
 *
 * Composed of two signals, not just MAX(created_at), because the join
 * tables are insert/delete-only (never UPDATEd — see migration 138's own
 * comment): `created_at` alone detects an ADDED mapping but is blind to a
 * pure UNMAPPING (a row deleted with nothing inserted after it — the
 * remaining max `created_at` wouldn't move). Folding in each table's live
 * row COUNT alongside MAX(created_at) catches that case too — a deletion
 * changes the count even when it doesn't change the max timestamp.
 *
 * Deliberately does NOT fold in `locations` table changes (e.g. a business
 * going inactive) — out of this task's explicit scope per the brief, which
 * only asked for `gifts` + the three join tables. Documented here as a
 * real, accepted limitation: today, a business leaving LIVE does not by
 * itself bump `inventoryVersion` (the affected Gift's own eligibility WILL
 * still be recomputed correctly on any request that re-fetches candidates —
 * this only affects whether a CACHED result set gets invalidated
 * automatically). Flagged for whoever wires the actual result cache in a
 * later task to decide whether `locations.updated_at` needs to be added to
 * this computation then.
 */
export async function getInventoryVersion() {
  const [giftsRes, categoryRes, preferencesRes, occasionsRes, wishesRes, attributesRes, linksRes] = await Promise.all([
    supabaseAdmin.from('gifts').select('updated_at'),
    supabaseAdmin.from('gift_give_category').select('created_at'),
    supabaseAdmin.from('gift_give_preferences').select('created_at'),
    supabaseAdmin.from('gift_give_occasions').select('created_at'),
    // Review-doc item 15 — gift_give_wishes (migration 171) folded in
    // here the same way the other three join tables already are, so a
    // wish-tagging change invalidates any cached Give result set.
    supabaseAdmin.from('gift_give_wishes').select('created_at'),
    // Review #20 — gift_attributes (migration 177), folded in the same way.
    selectOptional('gift_attributes', 'created_at'),
    // Gift Matching Center - an edit to the attribute mappings changes results for the same Gifts.
    selectOptional('give_attribute_links', 'created_at'),
  ]);
  for (const res of [giftsRes, categoryRes, preferencesRes, occasionsRes, wishesRes]) {
    if (res.error) throw res.error;
  }

  const giftRows = giftsRes.data ?? [];
  const categoryRows = categoryRes.data ?? [];
  const preferenceRows = preferencesRes.data ?? [];
  const occasionRows = occasionsRes.data ?? [];
  const wishRows = wishesRes.data ?? [];
  const attributeRows = attributesRes.data ?? [];
  const linkRows = linksRes.data ?? [];

  const maxGiftUpdatedAt = maxTimestampMs(giftRows, 'updated_at');
  const maxJoinCreatedAt = Math.max(
    maxTimestampMs(categoryRows, 'created_at'),
    maxTimestampMs(preferenceRows, 'created_at'),
    maxTimestampMs(occasionRows, 'created_at'),
    maxTimestampMs(wishRows, 'created_at'),
    maxTimestampMs(attributeRows, 'created_at'),
    maxTimestampMs(linkRows, 'created_at')
  );
  const joinRowCount = categoryRows.length + preferenceRows.length + occasionRows.length + wishRows.length + attributeRows.length + linkRows.length;

  return `${maxGiftUpdatedAt}:${maxJoinCreatedAt}:${joinRowCount}`;
}

/**
 * Reads a table that may not exist yet (a migration not applied in this
 * environment). A missing table behaves as "no rows" instead of taking the
 * whole Give engine down; every other error is still thrown.
 */
async function selectOptional(table, columns) {
  const res = await supabaseAdmin.from(table).select(columns);
  if (res.error && (res.error.code === '42P01' || res.error.code === 'PGRST205' || /does not exist|schema cache/i.test(res.error.message ?? ''))) {
    return { data: [], error: null };
  }
  return res;
}

// ─── Candidate-row assembly — the real DB read this engine operates on ────

// Exported (Give Admin, track 02, TASK 2) — `services/adminGive.business.service.js`
// needs this exact same "does this location have real, usable coordinates"
// check for its own `geocoding_status`/`INVALID_LOCATION` computation,
// rather than re-deriving the identical rule a second time.
export function hasFiniteCoordinates(coordinates) {
  const lat = Number(coordinates?.lat);
  const lng = Number(coordinates?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng);
}

/**
 * Pulls every Gift in the catalog (NOT filtered to `published`/in-window —
 * see this file's header for why) joined with its location, Give taxonomy
 * mapping, rating aggregate, and distance from the query's reference point,
 * shaped exactly like the reference `Gift` dataclass so the pure functions
 * above can run on it unchanged.
 *
 * Scale: same "live computation, no materialized column" precedent
 * `lg.public.service.js` already established (103 gifts / 96 published at
 * last real count) — a full-table read here, no `.in()` chunking needed.
 *
 * `query` here is a superset of the reference `Query` dataclass: it also
 * carries `lat`/`lng` (the resolved reference point), since the Python
 * reference's `active_location_id` was only ever an opaque label
 * ("haarlem"/"Near me") for its own in-memory tests — real distance
 * computation needs actual coordinates, which the future TASK 3 route is
 * responsible for resolving (Haarlem fallback vs. Near me vs. manual pin)
 * before calling this function.
 */
export async function fetchGiveCandidateGifts(query) {
  const nowIso = now();

  const { data: giftRows, error: giftsError } = await supabaseAdmin
    .from('gifts')
    .select('id, location_id, price_cents, type, status, end_date, quantity_limit, quantity_sold, availability_state, is_flexible_value, enabled_value_cents, flexible_markup_cents, location:locations(id, active, coordinates, city_id, city:cities(area_id), availability_state, partner_id, partner:partners(onboarding_status, active))');
  // (11 Nov) a flexible Gift is a Give result only with enabled amounts: `gift_live` below is false for one without (hasNoSellableAmounts).
  if (giftsError) throw giftsError;

  const gifts = giftRows ?? [];
  if (!gifts.length) return [];

  const [categoryRes, preferenceRes, occasionRes, wishRes, taxonomyRes, attributeRes, activeAttributesRes, goalWishRes, goalWishItemsRes, linkRes, goalItemsRes, ratingAggregates] = await Promise.all([
    supabaseAdmin.from('gift_give_category').select('gift_id, category_id'),
    supabaseAdmin.from('gift_give_preferences').select('gift_id, preference_id'),
    supabaseAdmin.from('gift_give_occasions').select('gift_id, occasion_id'),
    // Review-doc item 15 — gift_give_wishes (migration 171), same shape as
    // the other join-table fetches above.
    supabaseAdmin.from('gift_give_wishes').select('gift_id, wish_key'),
    supabaseAdmin.from('give_taxonomy_items').select('id, active, "group"').eq('group', 'category'),
    // Review #20 — a Gift's attributes, compared by id. Only ACTIVE
    // attributes count (a deactivated one keeps its history on the Gift but
    // no longer takes part in matching).
    selectOptional('gift_attributes', 'gift_id, attribute_id'),
    supabaseAdmin.from('give_taxonomy_items').select('id').eq('group', 'attribute').eq('active', true),
    // #52 Give 2.0 - a Gift's goal wishes (migration 182); a Gift matches a goal through any wish filed under it.
    selectOptional('gift_give_goal_wishes', 'gift_id, goal_wish_id'),
    supabaseAdmin.from('give_taxonomy_items').select('id, goal_id, system_key').eq('group', 'goal_wish').eq('active', true),
    // Gift Matching Center - Admin mappings from attributes to goals / wishes / outcomes / relationships (migration 189).
    selectOptional('give_attribute_links', 'attribute_id, target_type, target_key'),
    supabaseAdmin.from('give_taxonomy_items').select('id, system_key').eq('group', 'goal').eq('active', true),
    getRatingAggregatesForGifts(gifts.map((g) => g.id)),
  ]);
  if (categoryRes.error) throw categoryRes.error;
  if (preferenceRes.error) throw preferenceRes.error;
  if (occasionRes.error) throw occasionRes.error;
  if (wishRes.error) throw wishRes.error;
  if (taxonomyRes.error) throw taxonomyRes.error;

  // Simplified gift mapping (27 Oct 2026): a Gift can carry several categories (Admin assigns them).
  const categoriesByGift = new Map();
  for (const r of categoryRes.data ?? []) {
    if (!categoriesByGift.has(r.gift_id)) categoriesByGift.set(r.gift_id, []);
    categoriesByGift.get(r.gift_id).push(r.category_id);
  }

  const preferencesByGift = new Map();
  for (const r of preferenceRes.data ?? []) {
    if (!preferencesByGift.has(r.gift_id)) preferencesByGift.set(r.gift_id, new Set());
    preferencesByGift.get(r.gift_id).add(r.preference_id);
  }

  const occasionsByGift = new Map();
  for (const r of occasionRes.data ?? []) {
    if (!occasionsByGift.has(r.gift_id)) occasionsByGift.set(r.gift_id, new Set());
    occasionsByGift.get(r.gift_id).add(r.occasion_id);
  }

  const activeAttributeIds = new Set((activeAttributesRes.data ?? []).map((a) => a.id));
  const attributesByGift = new Map();
  for (const r of attributeRes.data ?? []) {
    if (!activeAttributeIds.has(r.attribute_id)) continue;
    if (!attributesByGift.has(r.gift_id)) attributesByGift.set(r.gift_id, new Set());
    attributesByGift.get(r.gift_id).add(r.attribute_id);
  }

  const wishesByGift = new Map();
  for (const r of wishRes.data ?? []) {
    if (!wishesByGift.has(r.gift_id)) wishesByGift.set(r.gift_id, new Set());
    wishesByGift.get(r.gift_id).add(r.wish_key);
  }

  const goalByWish = new Map((goalWishItemsRes.data ?? []).map((w) => [w.id, w.goal_id]));
  const goalWishesByGift = new Map();
  const goalsByGift = new Map();
  for (const r of goalWishRes.data ?? []) {
    if (!goalByWish.has(r.goal_wish_id)) continue; // inactive/removed wish
    if (!goalWishesByGift.has(r.gift_id)) goalWishesByGift.set(r.gift_id, new Set());
    goalWishesByGift.get(r.gift_id).add(r.goal_wish_id);
    if (!goalsByGift.has(r.gift_id)) goalsByGift.set(r.gift_id, new Set());
    goalsByGift.get(r.gift_id).add(goalByWish.get(r.goal_wish_id));
  }

  // Gift Matching Center: a Gift also matches a goal / wish / outcome / relationship through the Admin-linked attributes it carries.
  // The effective sets are the union of the Gift's own tags and the linked ones (a signal is counted once, never twice).
  const goalIdByKey = new Map((goalItemsRes.data ?? []).map((g) => [g.system_key, g.id]));
  const goalWishIdByKey = new Map((goalWishItemsRes.data ?? []).map((w) => [w.system_key, w.id]));
  const linksByAttribute = new Map();
  for (const l of linkRes.data ?? []) {
    if (!linksByAttribute.has(l.attribute_id)) linksByAttribute.set(l.attribute_id, []);
    linksByAttribute.get(l.attribute_id).push(l);
  }
  const linkedByGift = new Map();
  for (const [giftId, attrIds] of attributesByGift) {
    const eff = { outcomes: new Map(), goalWishes: new Map(), goals: new Map(), relationships: new Map() };
    const add = (m, key, attrId) => { if (!m.has(key)) m.set(key, []); m.get(key).push(attrId); };
    for (const attrId of attrIds) {
      for (const l of linksByAttribute.get(attrId) ?? []) {
        if (l.target_type === 'outcome') add(eff.outcomes, l.target_key, attrId);
        else if (l.target_type === 'goal_wish' && goalWishIdByKey.has(l.target_key)) add(eff.goalWishes, goalWishIdByKey.get(l.target_key), attrId);
        else if (l.target_type === 'goal' && goalIdByKey.has(l.target_key)) add(eff.goals, goalIdByKey.get(l.target_key), attrId);
        else if (l.target_type === 'relationship') add(eff.relationships, l.target_key, attrId);
      }
    }
    linkedByGift.set(giftId, eff);
  }
  const union = (direct, linked) => new Set([...(direct ?? []), ...(linked ? linked.keys() : [])]);

  const activeCategoryIds = new Set((taxonomyRes.data ?? []).filter((t) => t.active).map((t) => t.id));

  const refPoint = resolveReferencePoint(query.lat, query.lng);
  const withDist = withDistance(gifts, refPoint, (g) => g.location?.coordinates);

  return withDist.map((g) => {
    const giftCategories = categoriesByGift.get(g.id) ?? [];
    const activeGiftCategories = giftCategories.filter((id) => activeCategoryIds.has(id));
    // `category` = the first ACTIVE category (fallback: the first one); `categories` = all of them. A Gift with only one valid category participates.
    const categoryId = activeGiftCategories[0] ?? giftCategories[0] ?? null;
    const rating = ratingAggregates.get(g.id);
    return {
      gift_id: g.id,
      business_id: g.location_id,
      // the business's place and region (30 Nov 2026 region / place selection, lib/regionFilter.js)
      city_id: g.location?.city_id ?? null,
      coordinates: g.location?.coordinates ?? null, // distance to several selected places (lg.give3.service.js nearestKm)
      area_id: g.location?.city?.area_id ?? null,
      price_cents: g.price_cents,
      // Client decision 11 Nov: a multi-amount Value Gift is one candidate with several prices (amount + markup, ascending). Budget
      // matching picks the amount that fits (lg.give3.service.js budgetPriceCents); [] for every other Gift.
      amount_prices_cents: enabledValueCents(g).map((v) => amountPriceCents(g, v)),
      amount_values_cents: enabledValueCents(g),
      category: categoryId,
      categories: new Set(activeGiftCategories),
      preferences: preferencesByGift.get(g.id) ?? new Set(),
      occasions: occasionsByGift.get(g.id) ?? new Set(),
      wishes: union(wishesByGift.get(g.id), linkedByGift.get(g.id)?.outcomes),
      attributes: attributesByGift.get(g.id) ?? new Set(),
      goal_wishes: union(goalWishesByGift.get(g.id), linkedByGift.get(g.id)?.goalWishes),
      goals: union(goalsByGift.get(g.id), linkedByGift.get(g.id)?.goals),
      relationships: new Set(linkedByGift.get(g.id)?.relationships.keys() ?? []),
      // which attributes produced each linked signal (for the Admin Match Simulator's score breakdown)
      linked_via: linkedByGift.get(g.id) ?? null,
      gift_type: g.type,
      rating: rating?.average ?? 0,
      review_count: rating?.count ?? 0,
      // withDistance returns distance_m (meters); the reference works in
      // km — converted right here, the one documented conversion point.
      // No reference point / no coordinates → treated as "outside any
      // radius" (Infinity), same "can't prove it's in range, don't guess"
      // posture lg.public.service.js already uses for missing coordinates.
      distance_km: g.distance_m == null ? Infinity : g.distance_m / 1000,
      // Review #10 - a Gift or business an Admin stopped for sale (or made not redeemable) is not offered.
      business_live: g.location?.active === true && (g.location?.availability_state ?? 'live') === 'live' && !isPartnerNotLive(g.location),
      gift_live: g.status === 'published' && (g.availability_state ?? 'live') === 'live' && !hasNoSellableAmounts(g),
      // Known gap (documented, not fixed here — see this task's own brief):
      // no start_date/business-timezone column exists anywhere in this
      // schema, so "current business-local time is inside the validity
      // window" can only be evaluated against `end_date` in UTC, same
      // limitation fetchDiscoverableGiftRows() already has.
      valid_now: g.end_date == null || g.end_date >= nowIso,
      sellable: g.status === 'published' && (g.quantity_limit == null || g.quantity_sold < g.quantity_limit),
      location_valid: hasFiniteCoordinates(g.location?.coordinates),
      matching_complete: categoryId != null,
      category_active: activeGiftCategories.length > 0,
    };
  });
}
