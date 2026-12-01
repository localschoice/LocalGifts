/**
 * services/lg.give3.service.js
 *
 * GMC - the ONE matching engine behind Give, Home and Discover results (Simplified gift mapping, 27 Oct 2026). Hard eligibility is the
 * shared predicate (`eligibilityReasons`: LIVE business + Gift, valid, sellable, positive EUR price, location, an active category).
 * EVERY eligible LIVE Gift is in the pool - no "show in Give" switch, no manual inclusion, ranking or featured override. Gift
 * classification is only what Admin assigned: categories (>= 1), Moments and Interests (both optional), plus Admin-assigned occasions.
 *
 * Ranking priority (deterministic): selected business / category, Interest matches, active Moment and occasion matches, rating, review
 * count, distance, stable Gift id. Rules: budget is the only mandatory preference (integer cents, inclusive); preference chips are an OR
 * filter over the Gift's assigned Interests (none selected = Everything); a selected Moment needs the Gift to carry it, and only the
 * strongest available relevance layer is shown - weaker Gifts never pad it, the customer must ask to broaden (`broaden`); at most 3
 * results per list; Best Match only when one Gift is the unique winner on relevance (otherwise "Good options"); one separate
 * over-budget suggestion (finite maximum only, within EUR 20.00, smallest overrun). Only the number of SELECTED interests a Gift matches
 * counts, so tagging a Gift with many options gives it no advantage.
 */
import { haversineKm } from './fulfilment.service.js';

import supabaseAdmin from '../config/supabaseAdmin.js';
import { eligibilityReasons, fetchGiveCandidateGifts } from './lg.give.service.js';
import { DEFAULT_MAX_DISTANCE_KM } from './lg.public.service.js';
import { GIVE_ROUTE } from '../constants/give.js';
import { passesStep2 } from './lg.give3.step2.service.js';

/** Distance in km from a business to the nearest of several centres; Infinity without coordinates (outside any radius). */
export function nearestKm(coords, centres) {
  const lat = Number(coords?.lat); const lng = Number(coords?.lng);
  if (!coords || !Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) return Infinity;
  let best = Infinity;
  for (const c of centres) best = Math.min(best, haversineKm(lat, lng, c.lat, c.lng));
  return best;
}

export const GIVE3_LEVEL = { LOCAL: 0, GOAL_OR_OCCASION: 1, SUBGOAL: 2, EXPLICIT_WISH: 3 };
export const GIVE3_TOP_N = 3;
export const GIVE3_ABOVE_BUDGET_MAX_CENTS = 2000;
export const GIVE3_MATCHING_CONFIG_VERSION = 'gmc-simplified-1';
export const GIVE3_REFINE_GROUPS = ['vibe', 'interest', 'where', 'planning', 'gift_kind'];

// Compatibility with the verified relationship logic already in GMC (give_attribute_links targets use the five legacy keys).
export const GIVE3_RELATIONSHIP_COMPAT = {
  partner: 'partner', friend: 'friend', friends: 'friend', family: 'family', mother_figure: 'family', father_figure: 'family',
  child: 'family', colleague: 'colleague', myself: null, someone_else: null,
};

const EMPTY = new Set();
const asSet = (v) => (v instanceof Set ? v : new Set(v ?? []));
const count = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n += 1; return n; };

// ─── Relevance level ────────────────────────────────────────────────────────

/** The strongest applicable level for the customer's explicit context, and (when `broaden`) exactly one applicable step below it. */
export function resolveRelevanceLevel(query, { broaden = false } = {}) {
  const available = [];
  if (query.momentKey) available.push(GIVE3_LEVEL.SUBGOAL); // a selected Moment (level 2)
  if (query.occasionKey) available.push(GIVE3_LEVEL.GOAL_OR_OCCASION); // a selected occasion (level 1)
  available.push(GIVE3_LEVEL.LOCAL);
  const strongest = available[0];
  const index = broaden && available.length > 1 ? 1 : 0;
  return { level: available[index], strongest, broadened: index === 1, canBroaden: !broaden && available.length > 1 };
}

/** Does the Gift carry the selected Moment (Admin-assigned)? */
function momentSignal(gift, query) {
  if (!query.momentKey) return { primary: 0, secondary: 0 };
  return { primary: asSet(gift.momentKeys).has(query.momentKey) ? 1 : 0, secondary: 0 };
}

function wishMatchCount() { return 0; } // the Wish / goal layers are retired: Admin classification is the only Gift mapping

function occasionRelevant(gift, query, ctx) {
  return Boolean(query.occasionKey) && count(asSet(ctx.legacyOccasionIds), asSet(gift.occasions)) > 0;
}

function relationshipRelevant() { return false; } // relationship signals came from the retired attribute links

/** Does the Gift belong to the pool of this relevance level? (2 = carries the Moment, 1 = carries the occasion, 0 = everyone eligible.) */
export function qualifiesForLevel(gift, level, query, ctx) {
  if (level === GIVE3_LEVEL.SUBGOAL) return momentSignal(gift, query).primary > 0;
  if (level === GIVE3_LEVEL.GOAL_OR_OCCASION) return occasionRelevant(gift, query, ctx);
  return true;
}

// ─── Refinements (verified Gift data only) ──────────────────────────────────

/** Retired: refinement groups (vibe, where, planning ...) came from the old attribute mapping. Kept as a no-op so old links still work. */
export function evaluateRefinements() {
  return { ok: true, count: 0, matchedKeys: [] };
}

/**
 * Interest chips (OR logic): the selected chips the Gift carries (Admin-assigned Interests). No chip selected = Everything = no filtering.
 */
export function evaluatePreferences(gift, query) {
  const wanted = asSet(query.preferenceKeys);
  if (!wanted.size) return { ok: true, count: 0, matchedKeys: [] };
  const have = asSet(gift.interestKeys);
  const matchedKeys = [...wanted].filter((k) => (k === LET_THEM_CHOOSE_KEY ? isLetThemChooseGift(gift) : k === TOGETHER_KEY ? isTogetherGift(gift) : have.has(k)));
  return { ok: matchedKeys.length > 0, count: matchedKeys.length, matchedKeys };
}

/**
 * "Laat ze zelf kiezen / Let Them Choose" (interest key `value`). Migration 192 seeds its rule as gift_type = value; the simplified engine
 * matched only Gifts an Admin had tagged with the chip. Give 10 Nov QA 03: it returns qualifying Value Gifts across all groups, and never an
 * Offer - so it now matches on the Gift's own type, tagged or not, and an Offer that was tagged with it does not match.
 */
export const LET_THEM_CHOOSE_KEY = 'value';
/**
 * "Samen genieten / Enjoy Together" (interest key `together`). ONE MASTER 13 Nov §03: it enforces VERIFIED suitability for two - the Gift
 * must carry the Admin-confirmed "Met wie? Voor twee" option. An interest tag alone (or a business-wide claim) is not enough.
 */
export const TOGETHER_KEY = 'together';
export function isTogetherGift(gift) {
  return asSet(gift.optionTags).has('who:for_two');
}
export function isLetThemChooseGift(gift) {
  return gift.gift_type === 'value';
}

export function withinBudget(priceCents, budget) {
  if (!Number.isInteger(priceCents) || priceCents <= 0) return false;
  if (budget.minCents != null && priceCents < budget.minCents) return false;
  return budget.maxCents == null || priceCents <= budget.maxCents;
}

/**
 * The price a Gift is matched at (client decision 11 Nov: one Value Gift, several amounts). A multi-amount Gift fits the budget when ANY
 * of its amounts does - it is matched at the lowest amount inside the budget; with none inside, at the lowest amount above it (so the
 * above-budget suggestion stays the smallest real overrun). Every other Gift has one price.
 * @returns {{ priceCents: number, valueCents: number|null }}
 */
export function budgetPriceCents(gift, budget) {
  const prices = gift.amount_prices_cents ?? [];
  if (!prices.length) return { priceCents: gift.price_cents, valueCents: null };
  const pick = (i) => ({ priceCents: prices[i], valueCents: gift.amount_values_cents?.[i] ?? null });
  const inside = prices.findIndex((p) => withinBudget(p, budget));
  if (inside >= 0) return pick(inside);
  const above = prices.findIndex((p) => budget.maxCents != null && p > budget.maxCents);
  return pick(above >= 0 ? above : 0);
}

// ─── Ranking ────────────────────────────────────────────────────────────────

/** Deterministic comparator: Interest matches, Moment, occasion, then rating / reviews / distance / Gift id. */
export function compareRows(a, b) {
  return ((b.refinementCount ?? 0) - (a.refinementCount ?? 0))
    || ((b.momentTier ?? 0) - (a.momentTier ?? 0))
    || (Number(b.occasion) - Number(a.occasion))
    || ((b.gift.rating ?? 0) - (a.gift.rating ?? 0))
    || ((b.gift.review_count ?? 0) - (a.gift.review_count ?? 0))
    || ((a.gift.distance_km ?? Infinity) - (b.gift.distance_km ?? Infinity))
    || String(a.gift.gift_id).localeCompare(String(b.gift.gift_id));
}

/** The relevance tuple Best Match is decided on (before any quality tie-breaker). */
const relevanceTuple = (r) => [r.refinementCount ?? 0, r.momentTier ?? 0, Number(r.occasion)];
function sameRelevance(a, b) {
  const x = relevanceTuple(a); const y = relevanceTuple(b);
  return x.every((v, i) => v === y[i]);
}

/**
 * Pure matching. `candidates`: Gift rows from fetchGive3Candidates(); `query`: validated customer context; `ctx`: taxonomy-derived sets
 * (subgoalWishCodes, goalWishCodes, legacyOccasionIds); `categories`: the main Business categories [{ id, sort_order }].
 */
export function matchGive3(candidates, query, ctx, categories = [], { broaden = false, explain = false } = {}) {
  const lvl = resolveRelevanceLevel(query, { broaden });
  // Brief 1 Dec 2026 (#2): with a region / place selection the distance is measured to the NEAREST selected place (query.centres,
  // resolved by the controller); the radius (none chosen = the 50 km wide area) applies around every centre.
  const centres = query.centres?.length ? query.centres : null;
  const engineQuery = { route: GIVE_ROUTE.UNSURE, radius_km: query.businessId ? Infinity : (query.radius_km ?? DEFAULT_MAX_DISTANCE_KM) }; // no radius chosen = the wider area (50 km), never the whole world
  const budget = query.budget;
  const pool = [];
  const aboveBudgetPool = [];
  const rows = [];

  for (const candidate of candidates) {
    const gift = centres ? { ...candidate, distance_km: nearestKm(candidate.coordinates, centres) } : candidate;
    const reasons = [...eligibilityReasons(gift, engineQuery)];
    if (query.businessId && gift.business_id !== query.businessId) reasons.push('wrong_business');
    const refinement = evaluateRefinements(gift, query);
    if (!refinement.ok) reasons.push('refinement_not_supported');
    const preference = evaluatePreferences(gift, query, ctx);
    if (!preference.ok) reasons.push('preference_not_supported');
    // Give Step 2 "Specifieke voorkeuren" (Met wie?, Aanbod, cuisines, diet, Gift Type, Locatie & kenmerken): hard filters on what Admin
    // confirmed for the Gift. Ranking is unchanged (brief: Top 3 / ranking logic unchanged).
    if (!passesStep2(gift, query.step2)) reasons.push('step2_not_supported');
    const moment = momentSignal(gift, query, ctx);
    const momentMode = lvl.level === GIVE3_LEVEL.SUBGOAL && Boolean(query.momentKey);
    const levelOk = qualifiesForLevel(gift, lvl.level, query, ctx);
    if (!levelOk) reasons.push('outside_relevance_level');
    const matched = budgetPriceCents(gift, budget);
    const priceOk = withinBudget(matched.priceCents, budget);
    const row = {
      gift, matchedPriceCents: matched.priceCents, matchedValueCents: matched.valueCents, wishCount: wishMatchCount(gift, lvl.level, query, ctx), refinementCount: refinement.count + preference.count, refinementKeys: refinement.matchedKeys,
      preferenceKeys: preference.matchedKeys,
      momentTier: momentMode ? (moment.primary > 0 ? 2 : moment.secondary > 0 ? 1 : 0) : 0,
      secondaryCount: momentMode ? moment.secondary : 0,
      occasion: occasionRelevant(gift, query, ctx), relationship: relationshipRelevant(gift, query), reasons,
    };
    if (!reasons.length) {
      if (priceOk) pool.push(row);
      else if (budget.maxCents != null && matched.priceCents > budget.maxCents && matched.priceCents <= budget.maxCents + GIVE3_ABOVE_BUDGET_MAX_CENTS) {
        row.aboveBudgetCandidate = true;
        aboveBudgetPool.push(row);
      }
    }
    if (!priceOk && !row.aboveBudgetCandidate) reasons.push('outside_budget');
    if (explain) rows.push(row);
  }

  pool.sort(compareRows);
  const overallTop3 = pool.slice(0, GIVE3_TOP_N);
  const ordered = [...categories].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const top3ByCategory = ordered.map((c) => ({ category_id: c.id, results: pool.filter((r) => asSet(r.gift.categories).has(c.id)).slice(0, GIVE3_TOP_N) }));

  // Best Match: a unique customer-relevance winner on a personal intent (never on broad discovery, never on rating alone).
  let bestMatch = null;
  if (lvl.level >= GIVE3_LEVEL.SUBGOAL && pool.length) {
    const [first, second] = pool;
    if (!second || !sameRelevance(first, second)) bestMatch = first;
  }

  // One separate above-budget alternative (ONE MASTER 13 Nov §05): only from the SAME relevance tier as the Top 3 (or, with no regular
  // result, the best tier among the candidates), then the nearest price above the ceiling, then the normal ranking. Never for Alles / €100+.
  let aboveBudget = null;
  if (budget.maxCents != null && aboveBudgetPool.length) {
    const tierOf = pool[0] ?? [...aboveBudgetPool].sort(compareRows)[0];
    const sameTier = aboveBudgetPool.filter((r) => sameRelevance(r, tierOf));
    sameTier.sort((a, b) => (a.matchedPriceCents - b.matchedPriceCents) || compareRows(a, b));
    aboveBudget = sameTier[0] ?? null;
  }

  return {
    level: lvl.level, strongestLevel: lvl.strongest, broadened: lvl.broadened, canBroaden: lvl.canBroaden,
    pool, overallTop3, top3ByCategory, bestMatch, aboveBudget,
    emptyStateCode: overallTop3.length ? null : 'no_matches',
    ...(explain ? { rows } : {}),
  };
}

// ─── Data loading ───────────────────────────────────────────────────────────

const must = (res, what) => { if (res.error) throw new Error(`${what}: ${res.error.message}`); return res.data ?? []; };

/** fetchGiveCandidateGifts() + each Gift's Admin-assigned Moments and Interests (keys). */
export async function fetchGive3Candidates({ lat, lng } = {}) {
  const base = await fetchGiveCandidateGifts({ lat, lng });
  const [momentLinks, moments, interestLinks, interests, optionLinks, cuisineLinks, options] = await Promise.all([
    supabaseAdmin.from('gift_give_moments').select('gift_id, moment_id'),
    supabaseAdmin.from('give3_moments').select('id, key').eq('active', true),
    supabaseAdmin.from('gift_give_interests').select('gift_id, interest_id'),
    supabaseAdmin.from('give3_preferences').select('id, key').eq('active', true).eq('is_all', false),
    supabaseAdmin.from('gift_give_options').select('gift_id, option_id'),
    supabaseAdmin.from('give3_gift_cuisines').select('gift_id, cuisine_id, active'),
    supabaseAdmin.from('give3_options').select('id, kind, key').eq('active', true).in('kind', ['who', 'offer', 'diet', 'environment', 'accessibility', 'facility', 'service', 'cuisine']),
  ]);
  // Step 2: what Admin confirmed per Gift, as "kind:key" (a switched-off option no longer takes part). A missing table (migration 218 not
  // applied yet) simply means no Step 2 data: every Step 2 filter then finds nothing, nothing else changes.
  const soft = (res) => (res.error && /does not exist|schema cache|PGRST205|42P01/i.test(`${res.error.code} ${res.error.message}`) ? [] : must(res, 'step 2 options'));
  const optionTagById = new Map(soft(options).map((o) => [o.id, `${o.kind}:${o.key}`]));
  const optionTagsByGift = new Map();
  const addTag = (giftId, optionId) => {
    const t = optionTagById.get(optionId);
    if (!t) return;
    if (!optionTagsByGift.has(giftId)) optionTagsByGift.set(giftId, new Set());
    optionTagsByGift.get(giftId).add(t);
  };
  for (const l of soft(optionLinks)) addTag(l.gift_id, l.option_id);
  for (const l of soft(cuisineLinks)) if (l.active !== false) addTag(l.gift_id, l.cuisine_id);
  const momentKeyById = new Map(must(moments, 'give3_moments').map((m) => [m.id, m.key]));
  const interestKeyById = new Map(must(interests, 'give3_preferences').map((i) => [i.id, i.key]));
  const momentKeysByGift = new Map();
  for (const l of must(momentLinks, 'gift_give_moments')) {
    const key = momentKeyById.get(l.moment_id);
    if (!key) continue; // a switched-off Moment no longer takes part
    if (!momentKeysByGift.has(l.gift_id)) momentKeysByGift.set(l.gift_id, new Set());
    momentKeysByGift.get(l.gift_id).add(key);
  }
  const interestKeysByGift = new Map();
  for (const l of must(interestLinks, 'gift_give_interests')) {
    const key = interestKeyById.get(l.interest_id);
    if (!key) continue;
    if (!interestKeysByGift.has(l.gift_id)) interestKeysByGift.set(l.gift_id, new Set());
    interestKeysByGift.get(l.gift_id).add(key);
  }
  return base.map((gift) => ({
    ...gift,
    momentKeys: momentKeysByGift.get(gift.gift_id) ?? EMPTY,
    interestKeys: interestKeysByGift.get(gift.gift_id) ?? EMPTY,
    optionTags: optionTagsByGift.get(gift.gift_id) ?? EMPTY,
  }));
}

/** Active main Business categories (Shops, Eat & Drink, Experiences, Services ...) - Admin-managed `main_categories`, not the Wish categories. */
export async function getMainBusinessCategories() {
  const rows = must(await supabaseAdmin.from('main_categories').select('id, name, name_nl, slug, image_url, sort_order, is_active').eq('is_active', true).order('sort_order', { ascending: true }), 'main_categories');
  return rows.map((c) => ({ id: c.id, slug: c.slug, label_en: c.name, label_nl: c.name_nl ?? c.name, image_url: c.image_url ?? null, sort_order: c.sort_order ?? 0 }));
}

/** Lookup sets for one request: the legacy (Admin-assigned) occasion ids of the chosen occasion. */
export async function buildMatchContext(query) {
  let legacyOccasionIds = new Set();
  if (query.occasionKey) {
    const { data: opt } = await supabaseAdmin.from('give3_options').select('id').eq('kind', 'occasion').eq('key', query.occasionKey).maybeSingle();
    if (opt) {
      const links = must(await supabaseAdmin.from('give3_occasion_links').select('legacy_occasion_id').eq('occasion_option_id', opt.id), 'give3_occasion_links');
      legacyOccasionIds = new Set(links.map((l) => l.legacy_occasion_id));
    }
  }
  return { legacyOccasionIds };
}

// ─── Response shaping ───────────────────────────────────────────────────────

const labelOf = (o) => (o ? { label_nl: o.label_nl, label_en: o.label_en } : null);

/** Up to three genuine reasons, only from what Admin assigned and the customer's own choices. */
export function buildMatchReasons(row, query, taxonomy) {
  const out = [];
  if (query.momentKey && row.momentTier > 0) {
    const moment = (taxonomy.moments ?? []).find((m) => m.key === query.momentKey);
    if (moment) out.push({ type: 'moment', key: moment.key, ...labelOf(moment) });
  }
  for (const k of row.preferenceKeys ?? []) out.push({ type: 'preference', key: k, ...labelOf((taxonomy.preferences ?? []).find((p) => p.key === k)) });
  if (row.occasion) out.push({ type: 'occasion', key: query.occasionKey, ...labelOf((taxonomy.occasions ?? []).find((o) => o.key === query.occasionKey)) });
  return out.filter((r) => r.label_nl || r.label_en).slice(0, 3);
}
