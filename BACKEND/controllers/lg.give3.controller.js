/**
 * controllers/lg.give3.controller.js
 *
 * GMC - GET /api/lg/give/match3 (Simplified gift mapping, 27 Oct 2026): validates the customer's context, runs the single GMC ranking path
 * (services/lg.give3.service.js) and returns the overall Top 3, a Top 3 per main category, the Best Match decision, one optional
 * above-budget suggestion and an honest empty state. Only `budget_min_cents` is mandatory. A direct Gift Details purchase never calls this.
 *
 * Query params: moment (key); preferences (csv of Interest keys, OR logic; empty or 'all' = Everything); relationship, occasion,
 * participant_count (keys); budget_min_cents (mandatory, integer >= 1), budget_max_cents (omit/empty = no upper limit); lat, lng, radius_km,
 * active_location_id; business_id (restrict to one Business); broaden=1 (customer explicitly asked for broader suggestions);
 * world=kids (+ kids_use=child|display) = LocalGifts for Kids, only Admin-approved Kids Gifts (same for counts3).
 * Old Give 2.0 params (goal, subgoal, wishes, vibe, interest, where, planning, gift_kind, cuisine) are accepted and ignored: Gifts are
 * classified only by Admin, so there is no second mapping to match them against.
 */
import { regionSelectionFromQuery } from '../lib/regionFilter.js';
import { resolveSelectionCentres } from '../services/lg.regions.service.js';
import { buildMatchResult } from '../services/lg.give3.matchExplain.service.js';
import { getGive3Taxonomy } from '../services/lg.give3.taxonomy.service.js';
import {
  matchGive3, fetchGive3Candidates, getMainBusinessCategories, buildMatchContext, buildMatchReasons,
  GIVE3_MATCHING_CONFIG_VERSION, GIVE3_ABOVE_BUDGET_MAX_CENTS,
} from '../services/lg.give3.service.js';
import { resolveActiveLocation, fetchDisplayFieldsForGifts } from '../services/lg.give.results.service.js';
import { getInventoryVersion } from '../services/lg.give.service.js';
import { DIMENSIONS, DIMENSION_KEYS, GIFT_TYPES, emptyStep2, computeStep2Counts } from '../services/lg.give3.step2.service.js';
import { getKidsEligibleGiftIds } from '../services/kids.service.js';
import { parseKidsWorld } from './lg.public.controller.js';

/**
 * LocalGifts for Kids: world=kids (+ kids_use, the app sends display = a child picks a present for an adult) limits the candidate pool
 * to Admin-approved Kids Gifts before any matching, so results, counts, totals and the above-budget suggestion only ever draw from it.
 * Returns the candidates unchanged in the regular world.
 */
async function kidsCandidates(candidates, kids) {
  if (!kids) return candidates;
  const eligible = await getKidsEligibleGiftIds({ use: kids.use });
  return candidates.filter((c) => eligible.has(c.gift_id));
}

// Step 2 query params: one csv per dimension (stable option keys) + gift_type. Validated against the ACTIVE taxonomy.
// A `who` param (old app tab / old link, "Met wie?" removed 26 Nov 2026) is not a dimension and is ignored.
const STEP2_PARAM = { offer: 'offers', cuisine: 'cuisines', diet: 'diets', environment: 'environment', accessibility: 'accessibility', facility: 'facilities', service: 'services' };
const STEP2_LIST = { cuisine: 'cuisines', diet: 'diets', environment: 'environment', accessibility: 'accessibility', facility: 'facilities', service: 'services' };

/** The active option keys per dimension, from the taxonomy (offers flattened over the A-D groups, de-duplicated). */
export function step2OptionKeys(taxonomy) {
  const s2 = taxonomy.step2 ?? {};
  const out = {};
  for (const dim of DIMENSION_KEYS) {
    if (dim === 'offer') out.offer = [...new Set((s2.offer_groups ?? []).flatMap((g) => g.offers.map((o) => o.key)))];
    else out[dim] = (s2[STEP2_LIST[dim]] ?? []).map((o) => o.key);
  }
  return out;
}

/** @returns {{ step2 } | { error: { code, message } }} */
export function parseStep2(q, taxonomy) {
  const keys = step2OptionKeys(taxonomy);
  const step2 = emptyStep2();
  for (const dim of DIMENSION_KEYS) {
    const wanted = [...new Set(csv(q[STEP2_PARAM[dim]]))].filter((k) => k !== 'all');
    const unknown = wanted.find((k) => !keys[dim].includes(k));
    if (unknown) return bad(`unknown_${DIMENSIONS[dim].kind}`, `"${unknown}" is not an active ${DIMENSIONS[dim].kind} option.`);
    step2[dim] = new Set(wanted);
  }
  if (q.gift_type) {
    if (!GIFT_TYPES.includes(String(q.gift_type))) return bad('unknown_gift_type', 'gift_type must be value or offer.');
    step2.giftType = String(q.gift_type);
  }
  return { step2 };
}

const csv = (v) => (v ?? '').toString().split(',').map((s) => s.trim()).filter(Boolean);
const bad = (code, message) => ({ error: { code, message } });

/** Validates against the ACTIVE taxonomy (server-side authority). Returns { query } or { error: { code, message } }. */
export function parseGive3Query(q, taxonomy) {
  const momentKey = q.moment ? String(q.moment) : null;
  if (momentKey && !(taxonomy.moments ?? []).some((m) => m.key === momentKey)) return bad('unknown_moment', `Moment "${momentKey}" does not exist or is not active.`);
  const preferenceKeys = [...new Set(csv(q.preferences))].filter((k) => k !== 'all');
  const validPrefs = new Set((taxonomy.preferences ?? []).filter((p) => !p.is_all).map((p) => p.key));
  const unknownPref = preferenceKeys.find((k) => !validPrefs.has(k));
  if (unknownPref) return bad('unknown_preference', `Preference "${unknownPref}" does not exist or is not active.`);

  const optionKey = (value, list, code) => {
    if (!value) return { value: null };
    return list.some((o) => o.key === value) ? { value: String(value) } : bad(code, `"${value}" is not an active option.`);
  };
  const rel = optionKey(q.relationship, taxonomy.relationships, 'unknown_relationship'); if (rel.error) return rel;
  const occ = optionKey(q.occasion, taxonomy.occasions, 'unknown_occasion'); if (occ.error) return occ;
  const par = optionKey(q.participant_count, taxonomy.participant_options, 'unknown_participant_count'); if (par.error) return par;

  // Budget: the only mandatory answer of guided Give (integer EUR cents).
  const min = q.budget_min_cents === undefined || q.budget_min_cents === '' ? null : Number(q.budget_min_cents);
  const max = q.budget_max_cents === undefined || q.budget_max_cents === '' ? null : Number(q.budget_max_cents);
  if (min == null) return bad('budget_required', 'A budget is required for guided Give matching.');
  if (!Number.isInteger(min) || min < 1) return bad('invalid_budget', 'budget_min_cents must be an integer number of cents >= 1.');
  if (max != null && (!Number.isInteger(max) || max < min)) return bad('invalid_budget', 'budget_max_cents must be an integer number of cents >= budget_min_cents (or omitted for no upper limit).');

  const lat = q.lat != null && q.lat !== '' ? Number(q.lat) : undefined;
  const lng = q.lng != null && q.lng !== '' ? Number(q.lng) : undefined;
  const radiusKm = q.radius_km != null && q.radius_km !== '' ? Number(q.radius_km) : undefined;
  if ([lat, lng, radiusKm].some((v) => v !== undefined && Number.isNaN(v))) return bad('invalid_location', 'lat, lng and radius_km must be numbers.');
  if ((lat != null) !== (lng != null)) return bad('invalid_location', 'lat and lng must be given together.');

  return {
    query: {
      momentKey, preferenceKeys: new Set(preferenceKeys), relationshipKey: rel.value, occasionKey: occ.value, participantCount: par.value,
      buyerJoining: q.buyer_joining === '1' || q.buyer_joining === 'true' ? true : null, // checked = true; anything else is UNKNOWN, never false
      budget: { minCents: min, maxCents: max }, radius_km: radiusKm, businessId: q.business_id ? String(q.business_id) : null,
      lat, lng, activeLocationId: q.active_location_id || null,
      region: regionSelectionFromQuery(q), // 30 Nov 2026: area_ids / city_ids (lib/regionFilter.js)
    },
    broaden: q.broaden === '1' || q.broaden === 'true',
  };
}

function shapeCard(row, display, query, taxonomy, level) {
  const g = row.gift;
  const d = display.get(g.gift_id) ?? {};
  return {
    gift_id: g.gift_id,
    title_nl: d.title_nl ?? null, title_en: d.title_en ?? null,
    // a multi-amount Value Gift: the face value of the amount that fits the budget (the apps add the markup, as for every flexible Gift)
    price_cents: row.matchedValueCents ?? g.price_cents, image_url: d.image_url ?? null,
    matched_value_cents: row.matchedValueCents ?? null, // a multi-amount Value Gift: the amount that fits the budget (opens preselected)
    type: d.type ?? null, value_cents: d.value_cents ?? null, is_flexible_value: d.is_flexible_value ?? false, enabled_value_cents: d.enabled_value_cents ?? null, flexible_markup_cents: d.flexible_markup_cents ?? 0,
    business: d.location ? { id: d.location.id, slug: d.location.slug, name: d.location.name, city: d.location.city } : null,
    category_id: g.category,
    category_ids: [...(g.categories ?? [])],
    distance_m: Number.isFinite(g.distance_km) ? Math.round(g.distance_km * 1000) : null,
    rating_average: g.review_count > 0 ? g.rating : null, rating_count: g.review_count,
    matched_refinement_count: row.refinementCount,
    verified_occasion_signal: row.occasion,
    match_reasons: buildMatchReasons(row, query, taxonomy, level),
    // #67: ONE verified match result per Gift drives the badge, the sentence and the preference badges (card + Gift detail).
    match: buildMatchResult(row, query, taxonomy),
  };
}

export const getGive3Match = async (req, res, next) => {
  try {
    const taxonomy = await getGive3Taxonomy();
    const parsed = parseGive3Query(req.query, taxonomy);
    if (parsed.error) return res.status(400).json({ error: parsed.error.code, message: parsed.error.message });
    const { query, broaden } = parsed;
    const s2 = parseStep2(req.query, taxonomy);
    if (s2.error) return res.status(400).json({ error: s2.error.code, message: s2.error.message });
    query.step2 = s2.step2;
    const kids = parseKidsWorld(req.query);
    if (kids?.error) return res.status(400).json({ error: kids.error });

    query.centres = await resolveSelectionCentres(query.region); // brief 1 Dec #2: radius around every selected place
    const { refPoint, activeLocation, activeLocationId } = await resolveActiveLocation({ lat: query.lat, lng: query.lng, activeLocationId: query.activeLocationId });
    const [candidates, categories, ctx, inventory] = await Promise.all([
      fetchGive3Candidates({ lat: refPoint?.lat, lng: refPoint?.lng }).then((c) => kidsCandidates(c, kids)),
      getMainBusinessCategories(),
      buildMatchContext(query),
      getInventoryVersion(),
    ]);

    const result = matchGive3(candidates, query, ctx, categories, { broaden });
    // "More to explore": the next matches in the SAME ranked pool after the overall Top 3 (real matches only, never padding from a weaker level).
    const exploreMore = result.pool.filter((r) => !result.overallTop3.includes(r)).slice(0, 6);
    const shown = [...result.overallTop3, ...result.top3ByCategory.flatMap((c) => c.results), ...exploreMore, ...(result.aboveBudget ? [result.aboveBudget] : [])];
    const display = await fetchDisplayFieldsForGifts([...new Set(shown.map((r) => r.gift.gift_id))]);
    const card = (row) => shapeCard(row, display, query, taxonomy, result.level);

    if (kids) res.set('Cache-Control', 'no-store'); // Kids eligibility applies to the next request (services/kids.service.js)
    res.status(200).json({
      relevance_level: result.level,
      strongest_level: result.strongestLevel,
      broadened: result.broadened,
      can_broaden: result.canBroaden,
      result_mode: result.emptyStateCode ? 'empty' : result.level >= 2 ? 'personal_match' : result.level === 1 ? 'broader_match' : 'local_discovery',
      total_matches: result.pool.length,
      overall_top3: result.overallTop3.map(card),
      explore_more: exploreMore.map(card),
      best_match_gift_id: result.bestMatch?.gift.gift_id ?? null,
      top3_by_category: result.top3ByCategory.map((c) => ({ ...categories.find((x) => x.id === c.category_id), results: c.results.map(card) })),
      above_budget_alternative: result.aboveBudget ? { ...card(result.aboveBudget), overrun_cents: result.aboveBudget.matchedPriceCents - query.budget.maxCents } : null,
      empty_state_code: result.emptyStateCode,
      empty_state_actions: result.emptyStateCode ? ['adjust_budget', 'change_preferences', ...(result.canBroaden ? ['broaden'] : []), 'discover'] : [],
      echo: {
        moment: query.momentKey, preferences: [...query.preferenceKeys],
        occasion: query.occasionKey,
        participant_count: query.participantCount, buyer_joining: query.buyerJoining, budget: query.budget, business_id: query.businessId,
        step2: { ...Object.fromEntries(DIMENSION_KEYS.map((d) => [d, [...query.step2[d]]])), gift_type: query.step2.giftType },
        capacity_filter_applied: false, // no verified Gift capacity data exists yet: the participant count filters nothing
        above_budget_max_overrun_cents: GIVE3_ABOVE_BUDGET_MAX_CENTS,
      },
      active_location: activeLocation,
      versions: { taxonomy: taxonomy.taxonomyVersion, matching_config: GIVE3_MATCHING_CONFIG_VERSION, inventory, location: activeLocationId },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/lg/give/counts3 - live Step 2 counts (Give brief section 07, counts rule 10 Nov 2026). Same params as match3. For every selectable
 * Step 2 option: the number of distinct eligible LIVE Gifts the results would draw from if the customer selected it (OR alternatives can
 * raise it, AND requirements can lower it, Gift Type replaces); for a selected option, the current number. One request for all three
 * accordions; the app ignores stale answers. Never counts on "All", budget, interests, headers or the CTA (those are not returned).
 */
export const getGive3Counts = async (req, res, next) => {
  try {
    const taxonomy = await getGive3Taxonomy();
    const parsed = parseGive3Query(req.query, taxonomy);
    if (parsed.error) return res.status(400).json({ error: parsed.error.code, message: parsed.error.message });
    const s2 = parseStep2(req.query, taxonomy);
    if (s2.error) return res.status(400).json({ error: s2.error.code, message: s2.error.message });
    const { query, broaden } = parsed;
    const kids = parseKidsWorld(req.query);
    if (kids?.error) return res.status(400).json({ error: kids.error });

    query.centres = await resolveSelectionCentres(query.region);
    const { refPoint } = await resolveActiveLocation({ lat: query.lat, lng: query.lng, activeLocationId: query.activeLocationId });
    const [candidates, ctx] = await Promise.all([
      fetchGive3Candidates({ lat: refPoint?.lat, lng: refPoint?.lng }).then((c) => kidsCandidates(c, kids)), // Kids: only eligible Gifts are counted
      buildMatchContext(query),
    ]);
    const poolIds = (step2) => matchGive3(candidates, { ...query, step2 }, ctx, [], { broaden }).pool.map((r) => r.gift.gift_id);
    const counts = computeStep2Counts(s2.step2, step2OptionKeys(taxonomy), poolIds);

    res.set('Cache-Control', 'no-store');
    // ONE MASTER 13 Nov §05: the pool size of the CURRENT selection. Never shown as a number; the app only uses a confirmed 0 to disable
    // "Toon cadeaus" and offer filter changes (unknown / loading is never treated as 0).
    const currentTotal = new Set(poolIds(s2.step2)).size;
    res.status(200).json({ counts, current_total: currentTotal, versions: { taxonomy: taxonomy.taxonomyVersion, matching_config: GIVE3_MATCHING_CONFIG_VERSION } });
  } catch (error) {
    next(error);
  }
};
