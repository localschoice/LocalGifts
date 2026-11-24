/**
 * services/lg.give.results.service.js
 *
 * Give (track 01) — TASK 3: HTTP-facing orchestration for
 * `GET /api/lg/give/results` and `GET /api/lg/give/places`.
 *
 * Deliberately kept separate from both `services/lg.give.service.js`
 * (TASK 2's pure eligibility/ranking engine — no HTTP/DB-shaping concerns
 * belong there) and `services/lg.give.taxonomy.service.js` (TASK 1's
 * taxonomy read). This file's job is: resolve the active location, call the
 * engine, then enrich the ≤4 winning gift ids with display fields (title/
 * image/location) the engine's own candidate rows don't carry — no new
 * eligibility/ranking/tiering rule is introduced here.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { resolveReferencePoint, withDistance, getHaarlemReferenceCoordinates, getRatingAggregatesForLocations } from './lg.public.service.js';
import { isHardEligible } from './lg.give.service.js';
import { GIVE_ROUTE, GIVE_BUDGET, GIVE_WISH_KEYS } from '../constants/give.js';
import { getActiveWishes } from './lg.give.taxonomy.service.js';

// ─── Taxonomy key resolution ────────────────────────────────────────────────
// The public API (matching TASK 1's own GET /api/lg/give/taxonomy, which
// returns `system_key` alongside `id`) accepts stable, human-readable
// `system_key`s for `category`/`preferences`/`occasion` — e.g. `food_drink`,
// `dining_out`. The ENGINE (services/lg.give.service.js), however, compares
// `gift.category`/`gift.preferences`/`gift.occasions` by their real
// `give_taxonomy_items.id` (uuid), since that's what `gift_give_category`/
// `preferences`/`occasions` actually store. This resolves the request's
// system_keys to their ids before building the engine's query object — a
// real bug caught during this task's own verification script (an unresolved
// system_key silently never matched any gift, since `gift.category` is
// always a uuid, `query.category` was a string like "food_drink" — every
// category-route request degraded straight to 3E/NO_STRONG_MATCH). An
// unresolvable category/preference/occasion key is a genuine client error,
// not a silent "no results" — surfaced as `{ error }` here, turned into a
// clean 400 by the controller (spec §10: "a recoverable API error retains
// all inputs", never a fake empty-result state).
export async function resolveTaxonomyKeys({ categoryKey, preferenceKeys = [], occasionKey }) {
  const allKeys = [categoryKey, ...preferenceKeys, occasionKey].filter(Boolean);
  if (!allKeys.length) return { categoryId: null, preferenceIds: [], occasionId: null };

  const isUuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

  const [{ data: taxItems }, { data: mainCats }, { data: catLabels }] = await Promise.all([
    supabaseAdmin.from('give_taxonomy_items').select('id, system_key, "group"'),
    supabaseAdmin.from('main_categories').select('id, name, slug'),
    supabaseAdmin.from('category_labels').select('id, name, main_category_id'),
  ]);

  const slugify = (str) =>
    (str || '')
      .toString()
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');

  let categoryId = null;
  if (categoryKey) {
    if (isUuid(categoryKey)) {
      const match = (mainCats ?? []).find((c) => c.id === categoryKey) ||
                    (taxItems ?? []).find((t) => t.id === categoryKey && t.group === 'category');
      categoryId = match?.id || categoryKey;
    } else {
      const match = (mainCats ?? []).find((c) => c.slug === categoryKey || slugify(c.name) === categoryKey) ||
                    (taxItems ?? []).find((t) => t.system_key === categoryKey && t.group === 'category');
      if (match) categoryId = match.id;
      else return { error: `unknown category "${categoryKey}"` };
    }
  }

  const preferenceIds = [];
  for (const key of preferenceKeys) {
    if (isUuid(key)) {
      const match = (catLabels ?? []).find((l) => l.id === key) ||
                    (taxItems ?? []).find((t) => t.id === key && t.group === 'preference');
      preferenceIds.push(match?.id || key);
    } else {
      const match = (catLabels ?? []).find((l) => slugify(l.name) === key) ||
                    (taxItems ?? []).find((t) => t.system_key === key && t.group === 'preference');
      if (match) preferenceIds.push(match.id);
      else return { error: `unknown preference "${key}"` };
    }
  }

  let occasionId = null;
  if (occasionKey) {
    if (isUuid(occasionKey)) {
      occasionId = occasionKey;
    } else {
      const match = (taxItems ?? []).find((t) => t.system_key === occasionKey && t.group === 'occasion');
      if (match) occasionId = match.id;
      else return { error: `unknown occasion "${occasionKey}"` };
    }
  }

  return { categoryId, preferenceIds, occasionId };
}

// ─── Wish key validation ────────────────────────────────────────────────────
// Review-doc item 15 — unlike category/preference/occasion, wishes are a
// fixed constant list (constants/give.js:GIVE_WISH_KEYS), not DB rows, so
// there's no UUID resolution to do — just validate the request's wish_keys
// are real ones, the same "unresolvable key is a client error, not silent
// no-results" posture resolveTaxonomyKeys() above already establishes.
// Review #12: wishes are Admin-managed rows now. A key that never existed is
// still a client error; a wish an Admin has since DEACTIVATED is silently
// dropped instead (a customer's saved selection must not break the page just
// because a wish was archived).
export async function resolveWishKeys(wishKeys = []) {
  if (!wishKeys.length) return { wishKeys: [] };
  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('system_key, active')
    .eq('group', 'wish');
  if (error) throw error;
  const known = data?.length ? new Map(data.map((w) => [w.system_key, w.active])) : new Map(GIVE_WISH_KEYS.map((k) => [k, true]));
  const unknown = wishKeys.find((key) => !known.has(key));
  if (unknown) return { error: `unknown wish "${unknown}"` };
  return { wishKeys: [...new Set(wishKeys.filter((key) => known.get(key)))] };
}

// ─── Active location resolution (spec §2) — shared by both routes ─────────
//
// 1. lat/lng given → use directly (already-validated Near me / manual pin;
//    the L1/L2 permission flow itself is frontend TASK 7, not this task).
// 2. Otherwise → Haarlem fallback, via the SAME `getHaarlemReferenceCoordinates()`
//    `GET /api/lg/reference-location` already uses — not a second hardcoded
//    coordinate pair.
//
// `activeLocationId` (the cache-key label) is a separate, deliberately loose
// concept from the coordinates themselves (spec: "does not affect matching,
// only lat/lng do"). Design call (documented, not silent): if the caller
// passes its own `active_location_id` (e.g. a named/manual location it
// already resolved client-side), that value is used verbatim; otherwise it
// defaults to `"near_me"` when coordinates were given directly, or
// `"haarlem"` when the Haarlem fallback was used — good enough for cache-key
// stability without inventing a full named-location registry this task
// doesn't need.
export async function resolveActiveLocation({ lat, lng, activeLocationId }) {
  const providedRefPoint = resolveReferencePoint(lat, lng);

  if (providedRefPoint) {
    return {
      refPoint: providedRefPoint,
      activeLocationId: activeLocationId || 'near_me',
      activeLocation: { label: activeLocationId || 'Near me', lat: providedRefPoint.lat, lng: providedRefPoint.lng, source: 'provided' },
    };
  }

  const haarlemCoords = await getHaarlemReferenceCoordinates();
  const refPoint = haarlemCoords ? resolveReferencePoint(haarlemCoords.lat, haarlemCoords.lng) : null;
  return {
    refPoint,
    activeLocationId: activeLocationId || 'haarlem',
    activeLocation: refPoint ? { label: 'Haarlem', lat: refPoint.lat, lng: refPoint.lng, source: 'fallback' } : null,
  };
}

// ─── Display enrichment for /give/results ──────────────────────────────────
// The engine's candidate rows only carry the minimal fields ranking needs
// (gift_id, business_id, price_cents, rating, ...) — this is the "second,
// cheap lookup by specific ids" the task brief calls for, modeled on
// lg.public.service.js:getPublishedGiftById's field selection (title/image/
// location), not a full re-scan of the catalog.
export async function fetchDisplayFieldsForGifts(giftIds) {
  const map = new Map();
  if (!giftIds.length) return map;

  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select('id, title_nl, title_en, image_url, type, value_cents, is_flexible_value, enabled_value_cents, flexible_markup_cents, location:locations(id, slug, name, city:cities(name))')
    .in('id', giftIds);
  if (error) throw error;

  for (const row of data ?? []) map.set(row.id, row);
  return map;
}

// Review-doc item 15 — "On each result card, show one matching wish
// label. If several match, use the first in the fixed option order."
// Review #12: that order is now the Admin-managed wish order (display_order),
// read live, not a hard-coded constant. Walks it once and returns the first
// key present in BOTH sets, or null when the customer selected no wishes (or
// none happen to match — the card simply shows no wish label in that case).
const EMPTY_SET = new Set();
function matchedWishKey(selectedWishes, giftWishes, wishOrder) {
  if (!selectedWishes || selectedWishes.size === 0) return null;
  for (const key of wishOrder ?? GIVE_WISH_KEYS) {
    if (selectedWishes.has(key) && (giftWishes ?? EMPTY_SET).has(key)) return key;
  }
  return null;
}

// Review #12 / #20 — the live match context (wish order, attribute labels),
// read from the Admin-managed taxonomy. Cached for a few seconds only, so an
// Admin edit shows up in Give results without a deployment or restart.
const MATCH_CONTEXT_TTL_MS = 10_000;
let matchContextCache = { at: 0, value: null };

async function getMatchContext() {
  const now = Date.now();
  if (matchContextCache.value && now - matchContextCache.at < MATCH_CONTEXT_TTL_MS) return matchContextCache.value;
  const [wishes, attrRes] = await Promise.all([
    getActiveWishes(),
    supabaseAdmin.from('give_taxonomy_items').select('*').eq('group', 'attribute').eq('active', true),
  ]);
  if (attrRes.error) throw attrRes.error;
  const value = {
    wishOrder: wishes.map((w) => w.key),
    wishes: new Map(wishes.map((w) => [w.key, { key: w.key, label_nl: w.label_nl, label_en: w.label_en, icon_key: w.icon_key ?? null }])),
    attributes: new Map((attrRes.data ?? []).map((a) => [a.id, {
      id: a.id,
      label_nl: a.label_nl,
      label_en: a.label_en,
      icon_key: a.icon_key,
      attribute_group_id: a.attribute_group_id,
      display_order: a.display_order,
    }])),
  };
  matchContextCache = { at: now, value };
  return value;
}

// "Result cards: strongest/matched only" (#20) — only the attributes the
// customer actually selected AND the Gift has, never the Gift's full list.
const MAX_MATCHED_ATTRIBUTES = 3;
function matchedAttributes(selectedAttributes, giftAttributes, attributeIndex) {
  if (!selectedAttributes || selectedAttributes.size === 0) return [];
  const out = [];
  for (const id of selectedAttributes) {
    if ((giftAttributes ?? EMPTY_SET).has(id) && attributeIndex?.has(id)) out.push(attributeIndex.get(id));
  }
  out.sort((a, b) => a.display_order - b.display_order);
  return out.slice(0, MAX_MATCHED_ATTRIBUTES);
}

/**
 * Shapes one engine-output gift into the HTTP response's result shape.
 * `recommendedReason` is only ever passed for the first result (design call
 * below) — every other position gets `null`.
 */
function shapeResultGift(engineGift, displayMap, recommendedReason = null, selectedWishes = null, ctx = null, selectedAttributes = null) {
  const display = displayMap.get(engineGift.gift_id) ?? {};
  return {
    gift_id: engineGift.gift_id,
    title_nl: display.title_nl ?? null,
    title_en: display.title_en ?? null,
    price_cents: engineGift.price_cents,
    image_url: display.image_url ?? null,
    // Added for the client's per-value-voucher image feature — the frontend
    // resolves a Value gift's real display image (one of 4 standard
    // denomination images) from `type` + `value_cents`, not `image_url`
    // alone, same as every other gift-image render site in the app.
    type: display.type ?? null,
    value_cents: display.value_cents ?? null,
    is_flexible_value: display.is_flexible_value ?? false,
    flexible_markup_cents: display.flexible_markup_cents ?? 0,
    location: display.location
      ? { id: display.location.id, slug: display.location.slug, name: display.location.name, city: display.location.city }
      : null,
    distance_m: Number.isFinite(engineGift.distance_km) ? Math.round(engineGift.distance_km * 1000) : null,
    // Same "never reviewed" convention as the rest of this API (Discover,
    // Gift Detail): null, not the engine's internal 0-for-ranking default.
    rating_average: engineGift.review_count > 0 ? engineGift.rating : null,
    rating_count: engineGift.review_count,
    recommended_reason: recommendedReason,
    matched_wish: matchedWishKey(selectedWishes, engineGift.wishes, ctx?.wishOrder),
    // Review #12 — the matched wish's Admin-managed labels, so a renamed or newly created wish reads correctly in NL/EN without a dictionary entry.
    matched_wish_detail: ctx?.wishes?.get(matchedWishKey(selectedWishes, engineGift.wishes, ctx?.wishOrder)) ?? null,
    matched_attributes: matchedAttributes(selectedAttributes, engineGift.attributes, ctx?.attributes),
  };
}

/**
 * "The first result explains why it appears" (spec §1). Design call
 * (documented, not silent): derived from the RESOLVED TIER/STATE, not
 * per-gift — the mock copy itself is state-driven, not gift-specific
 * ("At the place you chose · Within budget" applies to any gift shown in
 * state 3A, not something unique about that one gift). Computed once per
 * request for the first result only (also a documented design call — the
 * spec only requires it for the first result, and giving every result a
 * generic "this is the active tier" reason would be redundant noise).
 */
export function deriveRecommendedReason(state, query) {
  switch (state) {
    case '3A': // CHOSEN_PLACE
      return 'at_chosen_place_within_budget';
    case '3': // PREFERENCES
      return query.preferences && query.preferences.size > 0
        ? 'strongest_preference_match_within_budget'
        : 'exact_category_match_within_budget';
    case '3C': // PARTIAL
      return 'closest_category_match_within_budget';
    case '3B': // BROAD (unsure)
      return 'good_local_option';
    default: // 3D no-budget, 3E no-strong-match — no results to explain
      return null;
  }
}

export function buildGiveResultsResponse({ state, label, results, overBudget, query, activeLocation, versions, cacheKey }) {
  const displayIds = [...new Set([...results.map((r) => r.gift_id), overBudget?.gift_id].filter(Boolean))];
  return Promise.all([fetchDisplayFieldsForGifts(displayIds), getMatchContext()]).then(([displayMap, ctx]) => {
    const recommendedReason = deriveRecommendedReason(state, query);
    return {
      state,
      label,
      results: results.map((g, i) => shapeResultGift(g, displayMap, i === 0 ? recommendedReason : null, query.wishes, ctx, query.attributes)),
      over_budget_suggestion: overBudget ? shapeOverBudget(overBudget, displayMap) : null,
      active_location: activeLocation,
      versions,
      cache_key: cacheKey,
    };
  });
}

function shapeOverBudget(engineGift, displayMap) {
  const shaped = shapeResultGift(engineGift, displayMap, null);
  delete shaped.recommended_reason; // not part of this task's response example — a fixed UI copy, not a ranking-derived reason
  return shaped;
}

// ─── GET /api/lg/give/results-by-category (UXUI pack §3B) ──────────────────
// Shapes topResultsByCategory()'s engine groups into the HTTP response —
// same per-gift `shapeResultGift()` this file already uses, plus the
// category's own display fields (system_key/label_nl/label_en/icon_key)
// from `taxonomyCategories` (the real GET /api/lg/give/taxonomy categories
// array, already fetched by the controller — no second category query).
// Groups are ordered by the taxonomy's own `display_order`, same order
// every other category list in this app already uses.
export function buildGiveResultsByCategoryResponse({ groups, overBudget, query, activeLocation, versions, cacheKey, taxonomyCategories }) {
  const allGiftIds = groups.flatMap((g) => g.results.map((r) => r.gift_id));
  const displayIds = [...new Set([...allGiftIds, overBudget?.gift_id].filter(Boolean))];
  const categoryById = new Map((taxonomyCategories ?? []).map((c) => [c.id, c]));

  return Promise.all([fetchDisplayFieldsForGifts(displayIds), getMatchContext()]).then(([displayMap, ctx]) => {
    const shapedGroups = groups
      .map((group) => {
        const categoryInfo = categoryById.get(group.category_id);
        return {
          category_id: group.category_id,
          system_key: categoryInfo?.system_key ?? null,
          label_nl: categoryInfo?.label_nl ?? null,
          label_en: categoryInfo?.label_en ?? null,
          icon_key: categoryInfo?.icon_key ?? null,
          display_order: categoryInfo?.display_order ?? Number.MAX_SAFE_INTEGER,
          label: group.label,
          results: group.results.map((g, i) => shapeResultGift(g, displayMap, i === 0 ? 'good_local_option' : null, query.wishes, ctx, query.attributes)),
        };
      })
      .sort((a, b) => a.display_order - b.display_order);

    return {
      categories: shapedGroups,
      over_budget_suggestion: overBudget ? shapeOverBudget(overBudget, displayMap) : null,
      active_location: activeLocation,
      versions,
      cache_key: cacheKey,
    };
  });
}

// ─── /give/places ───────────────────────────────────────────────────────────

/**
 * A per-business "does this place have ANY hard-eligible Gift at all"
 * query — deliberately NOT `rankedInBudget`/`topResults` (those apply
 * budget). Reuses `isHardEligible` directly, with `route: PLACE` and
 * `selected_place_id` set to the candidate's OWN business id — this makes
 * `WRONG_BUSINESS` structurally unreachable (it's always the gift's own
 * business) and, since `eligibilityReasons()` only checks `OUTSIDE_RADIUS`
 * on non-PLACE routes, the radius gate is skipped too — exactly "hard
 * eligibility only, ignoring location radius and business selection" per
 * this task's own brief, without adding a third eligibility code path to
 * the TASK 2 engine file.
 */
function isPlaceEligible(gift) {
  const perGiftQuery = {
    route: GIVE_ROUTE.PLACE,
    budget: GIVE_BUDGET.ANY, // irrelevant — isHardEligible never applies budget
    selected_place_id: gift.business_id,
    radius_km: undefined,
    category: null,
    preferences: new Set(),
    occasion: null,
  };
  return isHardEligible(gift, perGiftQuery);
}

/**
 * `give_eligible_gift_count`/`selectable` per Place. `search` matches
 * Place name only (mirrors `GET /api/lg/places`' own search scope). Filters
 * to `active: true` locations, same visibility rule §14 of the LC API docs
 * documents for every other public location listing — an inactive business
 * shouldn't appear in "Find a place" search at all, not just render
 * unselectable (an unselectable-but-listed row is for an ACTIVE business
 * with zero eligible Gifts, a different case spec §2A explicitly covers).
 *
 * ⚠️ TASK 5 addition: `category`/`distance_m`/`rating_average`/`rating_count`
 * are new — TASK 3 deliberately deferred them ("no distance_m field exists
 * in this task's given response example... flagged here... in case a later
 * task wants distance-sorted place search"). TASK 5's own 2A "Find a place"
 * screen is that later task — the real mock (`LocalGifts_EN_02A_Find_a_place.png`)
 * shows "Coffee & lunch · 1.2 km" and "★ 4.6 (120)" on every row, so this
 * was closed now rather than shipping 2A with silently blank subtitles.
 * Reuses `resolveReferencePoint`/`withDistance` (Discover's own helpers,
 * already imported in this file) and `getRatingAggregatesForLocations`
 * (now exported from lg.public.service.js, same pattern TASK 2 already
 * established for `getRatingAggregatesForGifts`) — no new formula.
 */
export async function getGivePlaces({ search, candidates, lat, lng }) {
  const eligibleCountByBusiness = new Map();
  for (const gift of candidates) {
    if (!isPlaceEligible(gift)) continue;
    eligibleCountByBusiness.set(gift.business_id, (eligibleCountByBusiness.get(gift.business_id) ?? 0) + 1);
  }

  let query = supabaseAdmin
    .from('locations')
    .select('id, slug, name, category, images, coordinates, city:cities(name)')
    .eq('active', true);
  if (search) query = query.ilike('name', `%${search}%`);

  const { data: locations, error } = await query;
  if (error) throw error;

  const rows = locations ?? [];
  const refPoint = resolveReferencePoint(lat, lng);
  const withDist = withDistance(rows, refPoint, (loc) => loc.coordinates);
  const ratingMap = await getRatingAggregatesForLocations(rows.map((r) => r.id));

  return withDist.map((loc) => {
    const count = eligibleCountByBusiness.get(loc.id) ?? 0;
    const rating = ratingMap.get(loc.id);
    return {
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      category: loc.category,
      images: loc.images,
      city: loc.city,
      distance_m: loc.distance_m,
      rating_average: rating?.average ?? null,
      rating_count: rating?.count ?? 0,
      give_eligible_gift_count: count,
      selectable: count > 0,
    };
  });
}

// ─── #52 Give 2.0 - GET /api/lg/give/match ──────────────────────────────────

/**
 * Resolves the wizard's goal / wish system keys to taxonomy ids. An unknown key is a client error; an INACTIVE goal or
 * wish is silently dropped (a saved selection must not break the page because Admin archived an option). A wish must
 * belong to the goal when both are sent.
 */
export async function resolveGoalWish({ goalKey, wishKey }) {
  if (!goalKey && !wishKey) return { goalId: null, wishId: null };
  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, "group", goal_id, active')
    .in('group', ['goal', 'goal_wish']);
  if (error) throw error;
  const rows = data ?? [];
  const goal = goalKey ? rows.find((r) => r.group === 'goal' && r.system_key === goalKey) : null;
  if (goalKey && !goal) return { error: `unknown goal "${goalKey}"` };
  const wish = wishKey ? rows.find((r) => r.group === 'goal_wish' && r.system_key === wishKey) : null;
  if (wishKey && !wish) return { error: `unknown wish "${wishKey}"` };
  if (goal && wish && wish.goal_id !== goal.id) return { error: 'wish does not belong to the chosen goal' };
  // A wish implies its goal; only one goal is ever active in the wizard.
  const goalId = goal?.active === false ? null : (goal?.id ?? (wish ? wish.goal_id : null));
  const wishId = wish?.active === false ? null : (wish?.id ?? null);
  return { goalId, wishId };
}

export function buildGive2Response({ match, query, taxonomyCategories, activeLocation, versions }) {
  const giftIds = match.groups.flatMap((g) => g.results.map((r) => r.gift.gift_id));
  const categoryById = new Map((taxonomyCategories ?? []).map((c) => [c.id, c]));
  return Promise.all([fetchDisplayFieldsForGifts(giftIds), getMatchContext()]).then(([displayMap, ctx]) => {
    const selectedOutcomes = query.surpriseMe ? new Set() : new Set(query.outcomes);
    const selectedAttributes = new Set(['atmosphere', 'experience', 'interest'].flatMap((g) => [...(query.refine?.[g] ?? [])]));
    return {
      result_mode: match.resultMode,
      total: match.total,
      categories: match.groups.map((group) => {
        const info = categoryById.get(group.category_id);
        return {
          category_id: group.category_id,
          system_key: info?.system_key ?? null,
          label_nl: info?.label_nl ?? null,
          label_en: info?.label_en ?? null,
          icon_key: info?.icon_key ?? null,
          results: group.results.map((r) => ({
            ...shapeResultGift(r.gift, displayMap, null, selectedOutcomes, ctx, selectedAttributes),
            score: r.score,
            matched_signals: r.matchedSignals,
          })),
        };
      }),
      active_location: activeLocation,
      versions,
    };
  });
}
