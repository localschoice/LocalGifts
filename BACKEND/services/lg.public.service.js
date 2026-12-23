/**
 * services/lg.public.service.js
 *
 * Data layer for Localgifts' public Discover (Gifts + Places) / Gift Detail
 * / Business page. No auth — only 'published' gifts at active locations are
 * ever exposed.
 *
 * TASK 21 — Discover Backend Extension. Full rewrite of the Gifts query
 * (location/distance, sort, filters, tiered search) plus a new Places list
 * endpoint. See docs/LG_USER_GAP_ANALYSIS.md §5/§20.1-20.3, open questions
 * #3/#4, and this task's own CURRENT_TASK_PROMPT.md for the confirmed
 * starting point and design constraints.
 *
 * ── Architecture decision: live computation, not materialized columns ──
 * Real row counts checked before deciding (2026-09-02): 103 gifts (96
 * published), 72 locations, 194 gift_instances, 21 submitted gift_reviews.
 * At this scale, every aggregate this file needs (rating average/count,
 * paid-non-refunded sold count, eligible-gift count) is computed live, per
 * request, via a small number of bulk queries + in-memory grouping/sorting —
 * matching this project's own established MVP-scale precedent
 * (services/locations.service.js's in-memory distance filter,
 * services/business.lg.reviews.service.js's live rating average,
 * services/lg.customer.service.js's in-memory Used-tab sort from TASK 20).
 * A materialized/trigger-maintained column would be real over-engineering
 * at 96 published gifts — revisit if the catalog grows by orders of
 * magnitude.
 *
 * `locations.rating`/`locations.rating_count` (035/039 migrations) are
 * deliberately NOT wired here — TASK 17 confirmed they're already
 * unpopulated by the LG review system, and business.lg.reviews.service.js
 * already computes its own location rating average live rather than
 * reading them. Writing to those columns here would create a SECOND,
 * competing source of truth that could silently drift from the live
 * computation both this file and the merchant Reviews page already trust —
 * left untouched on purpose, not overlooked.
 */

import { getKidsEligibleGiftIds } from './kids.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { hasRegionSelection } from '../lib/regionFilter.js';
import { resolveSelectionCentres } from './lg.regions.service.js';
import { getBusinessPreferences, getBusinessUsageOptions } from './business.preferences.service.js';
import { usageGuideFor } from './usageContact.service.js';
import { publicLogoUrl } from './business.logo.service.js';
import { buildSubcategoryRules, filterRowsByUsage, giftPassesSubcategoryRules, isSmokeTestGift, loadSubcategoryParents } from './lg.discoverFilters.service.js';
import { placeStorePage } from '../lib/googlePlaces.js';
import { resolveStorePagePlaceId } from './googlePlaceLinks.service.js';
import { normalizeGoogleHours } from '../lib/googleHours.js';
import { resolveStoreLinks } from '../lib/storeLinks.js';
import { haversineKm } from './fulfilment.service.js';
import { getPublicMenuFormats } from './lg.menu.service.js';
import { isLocationLive } from '../lib/businessLive.js';
import { getLocalNow, upcomingExceptions } from '../lib/openingHours.js';
import { toGalleryPhotos } from './business.gallery.service.js';
import { getGroupedAttributesForGifts } from './giftAttributes.service.js';
import { hasNoSellableAmounts } from '../lib/giftAmounts.js';
import { consumerAvailability } from '../lib/availability.js';

import { GIFT_INSTANCE_STATUS, VALUE_GIFT_DENOMINATIONS_CENTS } from '../constants/localgifts.js';
import { isReferenceValueVerified } from '../constants/voucher.js';

const now = () => new Date().toISOString();

// ─── Shared card-shape field sets ───────────────────────────────────────────

const GIFT_CARD_FIELDS = `
  id,
  type,
  title_nl,
  title_en,
  category,
  category_label_id,
  price_cents,
  value_cents,
  image_url,
  is_flexible_value,
  enabled_value_cents,
  flexible_markup_cents,
  end_date,
  quantity_limit,
  quantity_sold,
  created_at,
  availability_state,
  location:locations(id, slug, name, category, images, city_id, city:cities(name, area_id), coordinates, active, availability_state, partner_id, partner:partners(onboarding_status, active)),
  category_label:category_labels(is_active)
`; // city_id + city.area_id: the region / place selection (lib/regionFilter.js)

const GIFT_DETAIL_FIELDS = `
  id,
  type,
  title_nl,
  title_en,
  description_nl,
  description_en,
  category,
  category_label_id,
  price_cents,
  value_cents,
  offer_conditions_nl,
  offer_conditions_en,
  validity_days,
  end_date,
  quantity_limit,
  quantity_sold,
  status,
  image_url,
  images,
  inclusions,
  is_flexible_value,
  enabled_value_cents,
  flexible_markup_cents,
  usage_options,
  together_eligible,
  together_verified_at,
  reference_value_cents,
  reference_value_verified_at,
  availability_state,
  location:locations(id, slug, name, address, images, coordinates, city:cities(name), active, availability_state, service_location, partner_id, partner:partners(onboarding_status, active)),
  category_label:category_labels(is_active)
`; // service_location: answer 16 "Waar te gebruiken?" (only the places this business really serves)

// Pre-launch QA fix (point 31, "Discover + Give eligibility") — real,
// live-confirmed gap: a gift linked to a `category_label_id` (the real
// admin-managed subcategory taxonomy, as opposed to the fixed legacy
// `category` enum) stayed fully visible/reachable in Discover even after
// an admin deactivated that exact label — confirmed live by deactivating
// a real category_labels row and finding the gift still returned 200 from
// its own Detail endpoint. Give's own engine (lg.give.service.js) already
// enforces this correctly (`category_active`); Discover never did. A gift
// with no `category_label_id` at all (only the legacy free-text
// `category` enum, which has no "active" concept) is unaffected — nothing
// to check for those.
function isCategoryTaxonomyActive(gift) {
  if (!gift.category_label_id) return true;
  return gift.category_label?.is_active === true;
}

const PLACE_FIELDS = 'id, slug, name, category, address, images, coordinates, city:cities(name)';

// Statuses that don't represent a real, still-counted paid sale — REFUNDED
// (money returned) and CANCELLED (spec §20.4: reserved for authorised
// administrative invalidation/correction — the sale is treated as void).
// Every other status (active/scheduled/delivered/delivery_failed/
// partially_redeemed/redeemed/expired) is a real paid-and-not-undone sale.
const SOLD_COUNT_EXCLUDED_STATUSES = [GIFT_INSTANCE_STATUS.REFUNDED, GIFT_INSTANCE_STATUS.CANCELLED];

// ─── Discoverable-Gift eligibility (§20.1) — the ONE shared source ─────────
// "Show only when GiftDefinition is published, Business/Place is active,
// the sales cutoff has not passed and the paid non-refunded sales limit has
// not been reached." Already correct per TASK 17 — untouched logic here,
// just centralized into one function both listPublishedGifts() AND
// listPlaces() call, per this task's own instruction not to re-derive it.

// Review #9 — occasion filter. Occasions are the Give taxonomy's own
// admin-managed `occasion` items (system_key), attached to gifts through
// `gift_give_occasions`; any-of semantics. Returns the matching gift ids.
async function resolveGiftIdsForOccasions(occasionKeys) {
  const { data: items, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id')
    .eq('group', 'occasion')
    .in('system_key', occasionKeys);
  if (error) throw error;
  if (!items?.length) return [];
  const { data: links, error: linkErr } = await supabaseAdmin
    .from('gift_give_occasions')
    .select('gift_id')
    .in('occasion_id', items.map((i) => i.id));
  if (linkErr) throw linkErr;
  return [...new Set((links ?? []).map((l) => l.gift_id))];
}

// Simplified gift mapping (27 Oct 2026): Discover reads the SAME Admin classification as Give. A Gift is only discoverable with at least
// one ACTIVE category, and a category filter means "carries that category" (a Gift can have several).
const DISCOVER_CATEGORY_SLUG = { shops: 'shops', groceries: 'shops', eat_drink: 'eat-drink', experiences: 'experiences', services_care: 'services-care', services: 'services-care' };
async function loadGiftIdsByActiveCategory() {
  const [mains, links] = await Promise.all([
    supabaseAdmin.from('main_categories').select('id, slug').eq('is_active', true),
    supabaseAdmin.from('gift_give_category').select('gift_id, category_id'),
  ]);
  if (mains.error) throw mains.error;
  if (links.error) throw links.error;
  const slugById = new Map((mains.data ?? []).map((m) => [m.id, m.slug]));
  const bySlug = new Map();
  const classified = new Set();
  for (const l of links.data ?? []) {
    const slug = slugById.get(l.category_id);
    if (!slug) continue; // an inactive category does not count
    classified.add(l.gift_id);
    if (!bySlug.has(slug)) bySlug.set(slug, new Set());
    bySlug.get(slug).add(l.gift_id);
  }
  return { classified, bySlug, slugById };
}

async function fetchDiscoverableGiftRows({ categories, subcategories, excludeSubcategories, usage, giftType, occasions, giftIds, kidsGiftIds } = {}) {
  // Give Home V15 occasion pages: restrict to an explicit (Admin-linked) id list. Same eligibility as Discover.
  if (giftIds && !giftIds.length) return [];
  // LocalGifts for Kids: only the Admin-approved Kids Gifts (a Set from kids.service.js; empty = Kids off / region not live).
  if (kidsGiftIds) {
    if (!kidsGiftIds.size) return [];
    const ids = giftIds ? giftIds.filter((id) => kidsGiftIds.has(id)) : [...kidsGiftIds];
    if (!ids.length) return [];
    const rows = [];
    for (const part of chunk(ids, IN_CHUNK_SIZE)) rows.push(...(await fetchDiscoverableGiftRows({ categories, subcategories, excludeSubcategories, usage, giftType, occasions, giftIds: part })));
    return rows;
  }
  const { classified, bySlug, slugById } = await loadGiftIdsByActiveCategory();
  let occasionGiftIds;
  if (occasions?.length) {
    occasionGiftIds = await resolveGiftIdsForOccasions(occasions);
    if (!occasionGiftIds.length) return [];
  }
  let query = supabaseAdmin
    .from('gifts')
    .select(GIFT_CARD_FIELDS)
    .eq('status', 'published')
    // (11 Nov) no blanket is_flexible_value filter any more: consumerAvailability below hides a flexible Gift without enabled amounts
    .or(`end_date.is.null,end_date.gte.${now()}`);

  if (categories?.length) {
    // Multi-select (Review #9): any-of across the chosen main categories; a Gift matches when it carries any of them.
    const ids = new Set();
    for (const c of categories) for (const id of bySlug.get(DISCOVER_CATEGORY_SLUG[c] ?? c) ?? []) ids.add(id);
    if (!ids.size) return [];
    query = query.in('id', [...ids]);
  }
  if (occasionGiftIds) query = query.in('id', occasionGiftIds);
  if (giftIds) query = query.in('id', giftIds);
  // Second filter level: with categories selected, subcategories narrow only their OWN category (brief 1 Dec 2026, #7; applied below in
  // JS, lg.discoverFilters.service.js). Without a category the old global include filter stays.
  if (subcategories?.length && !categories?.length) query = query.in('category_label_id', subcategories);
  if (giftType) query = query.eq('type', giftType);

  const { data, error } = await query;
  if (error) throw error;

  // Sold-out + inactive-location filtering stays in JS (not a DB-level
  // join filter) — matches this file's pre-existing convention for the
  // quantity check, and keeps the "Business/Place is active" half of the
  // eligibility rule (TASK 21's Part A fix) expressed the same simple way
  // rather than a `!inner` embedded-filter join that nothing else in this
  // codebase's LG surface currently relies on.
  let subRules = null;
  if (categories?.length && (subcategories?.length || excludeSubcategories?.length)) {
    const slugs = [...new Set(categories.map((c) => DISCOVER_CATEGORY_SLUG[c] ?? c))];
    const parents = await loadSubcategoryParents([...new Set([...(subcategories ?? []), ...(excludeSubcategories ?? [])])], slugById);
    subRules = { slugs, rules: buildSubcategoryRules(slugs, parents, subcategories, excludeSubcategories) };
  }
  const globalExclude = !categories?.length && excludeSubcategories?.length ? new Set(excludeSubcategories) : null;

  const eligible = (data ?? []).filter(
    (g) =>
      !isSmokeTestGift(g) &&
      (!subRules || giftPassesSubcategoryRules(g, subRules.slugs.filter((s) => bySlug.get(s)?.has(g.id)), subRules.rules)) &&
      (!globalExclude || !globalExclude.has(g.category_label_id)) &&
      g.location?.active === true &&
      // Review #10 - only LIVE Gifts of a LIVE business are discoverable.
      consumerAvailability({ gift: g, location: g.location }).state === 'live' &&
      (g.quantity_limit == null || g.quantity_sold < g.quantity_limit) &&
      classified.has(g.id) &&
      isCategoryTaxonomyActive(g)
  );
  return usage?.length ? filterRowsByUsage(eligible, usage) : eligible;
}

// ─── Aggregates (Part C) — bulk-computed, small scale, see file header ─────

// Manager-found-and-fixed (2026-09-04, while independently verifying
// TASK 29): PostgREST/Supabase rejects a request whose URL exceeds a
// ~16KB header limit — confirmed live, `HeadersOverflowError` — once an
// `.in(...)` filter carries a few hundred UUIDs (36 chars each). This
// project's own established convention of never cleaning up smoke-test
// data (`docs/WORKING_STYLE.md` principle #4's own examples) had, by this
// point, pushed real `gift_instances` past 670 rows — enough to break
// `GET /api/lg/gifts` outright (confirmed reproducible via direct curl:
// `{"error":"Internal server error"}` on every single call, not
// intermittent) for every real visitor, not just a smoke-test artifact.
// This is a genuine, launch-blocking bug independent of TASK 29, found
// incidentally while chasing an unrelated Playwright timeout during that
// task's verification — fixed directly rather than just logged, per this
// project's own precedent for a small, well-understood, high-severity fix
// (TASK 22/23's own manager-fixed gaps).
//
// Fix: chunk any `.in(...)` filter whose id list scales with total
// catalog/instance count (not a small, bounded set like a handful of
// locations or a fixed status list) into batches safely under the limit,
// run them in parallel, and merge — the standard mitigation PostgREST's
// own error `hint` recommends when an RPC-function rewrite isn't
// warranted yet. 150 ids/batch keeps every request comfortably under 8KB
// even for wider selects elsewhere in this file.
const IN_CHUNK_SIZE = 150;

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Per-Gift rating aggregate, sourced from gift_reviews.overall_rating
 * (TASK 19: the spec's single "headline" rating) for that gift template's
 * own instances, submitted reviews only. Two bulk queries (instances, then
 * reviews) rather than one embedded-filter query — simpler, and reliable at
 * this row count. Both `.in(...)` calls are chunked (see IN_CHUNK_SIZE's
 * own comment above) since both scale with total catalog/instance count.
 *
 * Exported (new pack, Give track 01 TASK 2) so `lg.give.service.js`'s
 * candidate-row assembly reuses this instead of a second rating query.
 */
export async function getRatingAggregatesForGifts(giftTemplateIds) {
  const result = new Map();
  if (!giftTemplateIds.length) return result;

  const instanceChunks = await Promise.all(
    chunk(giftTemplateIds, IN_CHUNK_SIZE).map((ids) =>
      supabaseAdmin.from('gift_instances').select('id, gift_template_id').in('gift_template_id', ids)
    )
  );
  for (const { error } of instanceChunks) if (error) throw error;
  const instances = instanceChunks.flatMap((r) => r.data ?? []);
  if (!instances.length) return result;

  const giftTemplateByInstance = new Map(instances.map((i) => [i.id, i.gift_template_id]));
  const instanceIds = [...giftTemplateByInstance.keys()];

  const reviewChunks = await Promise.all(
    chunk(instanceIds, IN_CHUNK_SIZE).map((ids) =>
      supabaseAdmin.from('gift_reviews').select('gift_instance_id, overall_rating').in('gift_instance_id', ids).not('submitted_at', 'is', null).is('hidden_at', null)
    )
  );
  for (const { error } of reviewChunks) if (error) throw error;
  const reviews = reviewChunks.flatMap((r) => r.data ?? []);

  const acc = new Map();
  for (const r of reviews ?? []) {
    if (r.overall_rating == null) continue;
    const giftId = giftTemplateByInstance.get(r.gift_instance_id);
    if (!giftId) continue;
    const entry = acc.get(giftId) ?? { sum: 0, count: 0 };
    entry.sum += r.overall_rating;
    entry.count += 1;
    acc.set(giftId, entry);
  }
  for (const [giftId, { sum, count }] of acc) {
    result.set(giftId, { average: Math.round((sum / count) * 10) / 10, count });
  }
  return result;
}

/**
 * Per-Location rating aggregate — same source, but keyed directly off
 * gift_reviews.location_id (no join needed, that column already exists).
 * Same computation business.lg.reviews.service.js's merchant Reviews
 * aggregate already does independently — deliberately not shared code
 * between them (different callers, different auth surfaces, and this one
 * only ever needs average+count, not the full review list) but the SAME
 * formula, so the two never disagree in practice.
 */
// Exported (Give track 01 TASK 5) so lg.give.results.service.js's
// getGivePlaces() reuses this instead of a second rating query — closes
// TASK 3's own flagged gap (no distance_m/rating on /give/places) now that
// TASK 5's 2A "Find a place" screen is the first real consumer needing it.
export async function getRatingAggregatesForLocations(locationIds) {
  const result = new Map();
  if (!locationIds.length) return result;

  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .select('location_id, overall_rating')
    .in('location_id', locationIds)
    .not('submitted_at', 'is', null)
    .is('hidden_at', null);
  if (error) throw error;

  const acc = new Map();
  for (const r of data ?? []) {
    if (r.overall_rating == null) continue;
    const entry = acc.get(r.location_id) ?? { sum: 0, count: 0 };
    entry.sum += r.overall_rating;
    entry.count += 1;
    acc.set(r.location_id, entry);
  }
  for (const [locId, { sum, count }] of acc) {
    result.set(locId, { average: Math.round((sum / count) * 10) / 10, count });
  }
  return result;
}

/**
 * `paid_non_refunded_sold_count` (§20.2) per Gift — a real count from
 * gift_instances excluding refunded/cancelled, NOT `gifts.quantity_sold`
 * (which counts every sale including refunds — confirmed in TASK 17).
 */
async function getPaidNonRefundedSoldCounts(giftTemplateIds) {
  const result = new Map();
  if (!giftTemplateIds.length) return result;

  const chunks = await Promise.all(
    chunk(giftTemplateIds, IN_CHUNK_SIZE).map((ids) =>
      supabaseAdmin
        .from('gift_instances')
        .select('gift_template_id, status')
        .in('gift_template_id', ids)
        .not('status', 'in', `(${SOLD_COUNT_EXCLUDED_STATUSES.join(',')})`)
    )
  );
  for (const { error } of chunks) if (error) throw error;
  const data = chunks.flatMap((r) => r.data ?? []);

  for (const row of data) {
    result.set(row.gift_template_id, (result.get(row.gift_template_id) ?? 0) + 1);
  }
  return result;
}

// ─── Distance (Part B) — ported pattern, not a new library ─────────────────
// haversineKm + in-memory filter, same as services/locations.service.js's
// own distance filter (its own comment: no PostGIS extension installed,
// in-memory is the right call at this scale). A Place with no coordinates
// (confirmed live: only 7 of 72 locations have them set today — flagged in
// this task's report, not silently ignored) is excluded whenever a radius
// filter is actively narrowing results (can't prove it's in range), but
// sorts to the back (never excluded outright) when only Nearest SORT is
// requested with no radius cap — same "can't disprove, don't guess" posture
// as the unrated-last rating rule.

export function resolveReferencePoint(lat, lng) {
  if (lat == null || lng == null) return null;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return null;
  return { lat: latNum, lng: lngNum };
}

export function withDistance(rows, refPoint, coordsOf) {
  if (!refPoint) return rows.map((r) => ({ ...r, distance_m: null }));
  return rows.map((r) => {
    const coords = coordsOf(r);
    if (!coords?.lat || !coords?.lng) return { ...r, distance_m: null };
    const km = haversineKm(coords.lat, coords.lng, refPoint.lat, refPoint.lng);
    return { ...r, distance_m: Math.round(km * 1000) };
  });
}

/**
 * Applies the radius filter — only when BOTH a reference point AND a
 * radius were given. Omitting `radiusKm` while a reference point IS given
 * is this API's explicit "no cap" signal for spec §20.1's "25+ km... no
 * extra radius cap" option — not a very-large-number hack, a real absence
 * of filtering (decided and documented per this task's brief).
 *
 * Exported (Give track 01 TASK 2) for reuse where useful — Give's own
 * eligibilityReasons() ended up re-checking radius in km directly against
 * the ported reference contract instead (see lg.give.service.js's header),
 * so this stays here as the Discover-side (meters-based) implementation.
 */
/**
 * "25+ km" (no radius chosen) means the wider area, NOT the whole world: a search location with no gift within this many km shows nothing
 * instead of gifts thousands of kilometres away (direct user report: Lahore showed Haarlem gifts at 5,945 km; 50 km = the city and its surroundings). Without any search location
 * (no lat/lng) nothing is distance-filtered at all.
 */
export const DEFAULT_MAX_DISTANCE_KM = 50;

export function applyRadiusFilter(rows, refPoint, radiusKm) {
  if (!refPoint) return rows;
  const radiusM = (radiusKm ?? DEFAULT_MAX_DISTANCE_KM) * 1000;
  return rows.filter((r) => r.distance_m != null && r.distance_m <= radiusM);
}

/**
 * Distance to the NEAREST of several centres (brief 1 Dec 2026, #2: "combine results around every selected centre"). One row per
 * Gift / Place stays one row, so nothing is duplicated; `distance_m` is the distance to the closest selected place.
 */
export function withDistanceToNearest(rows, points, coordsOf) {
  if (!points?.length) return rows.map((r) => ({ ...r, distance_m: null }));
  return rows.map((r) => {
    const c = coordsOf(r);
    const lat = Number(c?.lat); const lng = Number(c?.lng);
    if (!c || !Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) return { ...r, distance_m: null };
    let best = Infinity;
    for (const p of points) best = Math.min(best, haversineKm(lat, lng, p.lat, p.lng));
    return { ...r, distance_m: Math.round(best * 1000) };
  });
}

/**
 * The location filter of Discover / Places: the selected places (region / place selection, lib/regionFilter.js) are the centres,
 * else the given reference point. A row stays when it lies within the radius of at least one centre; no radius chosen ("25-50 km")
 * = the existing wide-area cap, the radius is never broadened silently.
 */
export async function applyLocationFilter(rows, refPoint, radiusKm, region, coordsOf) {
  const centres = hasRegionSelection(region) ? await resolveSelectionCentres(region) : [];
  const points = centres.length ? centres : refPoint ? [refPoint] : [];
  const withD = withDistanceToNearest(rows, points, coordsOf);
  return applyRadiusFilter(withD, points[0] ?? null, radiusKm);
}

// ─── Search relevance tiering (§20.3) ───────────────────────────────────────

function normalizeForSearch(s) {
  return (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Lowest (best) relevance tier across all candidate name fields — 0 exact, 1 prefix, 2 substring, null no match. */
function bestSearchRank(candidates, query) {
  const q = normalizeForSearch(query);
  if (!q) return null;
  let best = null;
  for (const raw of candidates) {
    const text = normalizeForSearch(raw);
    if (!text) continue;
    let rank = null;
    if (text === q) rank = 0;
    else if (text.startsWith(q)) rank = 1;
    else if (text.includes(q)) rank = 2;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best;
}

// ─── Sort contract (§20.2) — Gifts ──────────────────────────────────────────
// "Final id ordering is mandatory for stable pagination" — every comparator
// below ends on idAsc, directly or via the Recommended chain it delegates to.

function idAsc(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function distanceAsc(a, b) {
  const aD = a.distance_m ?? Infinity;
  const bD = b.distance_m ?? Infinity;
  return aD - bD;
}

/** Unrated (rating_count === 0) always sorts after any rated row, regardless of comparison direction. */
function unratedLast(a, b) {
  const aRated = (a.rating_count ?? 0) > 0;
  const bRated = (b.rating_count ?? 0) > 0;
  if (aRated === bRated) return 0;
  return aRated ? -1 : 1;
}

function compareRecommendedGifts(a, b) {
  return (
    unratedLast(a, b) ||
    (b.rating_average ?? 0) - (a.rating_average ?? 0) ||
    (b.rating_count ?? 0) - (a.rating_count ?? 0) ||
    (b.paid_non_refunded_sold_count ?? 0) - (a.paid_non_refunded_sold_count ?? 0) ||
    distanceAsc(a, b) ||
    new Date(b.created_at) - new Date(a.created_at) ||
    idAsc(a, b)
  );
}

function compareNearestGifts(a, b) {
  return distanceAsc(a, b) || compareRecommendedGifts(a, b);
}

function compareHighestRatedGifts(a, b) {
  return (
    unratedLast(a, b) ||
    (b.rating_average ?? 0) - (a.rating_average ?? 0) ||
    (b.rating_count ?? 0) - (a.rating_count ?? 0) ||
    distanceAsc(a, b) ||
    idAsc(a, b)
  );
}

// Added for the Discover "New Gifts in [city]" curated row (UXUI pack §2) —
// not a user-facing sort-dropdown option (that still only lists the 3
// contract sorts), just a direct backend param the frontend's preview-row
// fetch uses. Plain created_at desc, same final idAsc tie-break every other
// comparator here ends on.
function compareNewestGifts(a, b) {
  return new Date(b.created_at) - new Date(a.created_at) || idAsc(a, b);
}

// Review #9 — price and A-Z sorts. Same final idAsc tie-break as every
// other comparator here, so pagination stays stable.
function giftTitle(g) {
  return (g.title_en || g.title_nl || '').toLowerCase();
}
function compareGiftPriceAsc(a, b) {
  return (a.price_cents ?? 0) - (b.price_cents ?? 0) || idAsc(a, b);
}
function compareGiftPriceDesc(a, b) {
  return (b.price_cents ?? 0) - (a.price_cents ?? 0) || idAsc(a, b);
}
function compareGiftNameAsc(a, b) {
  return giftTitle(a).localeCompare(giftTitle(b)) || idAsc(a, b);
}

function pickGiftSortFn(sort) {
  if (sort === 'price_asc') return compareGiftPriceAsc;
  if (sort === 'price_desc') return compareGiftPriceDesc;
  if (sort === 'name_asc') return compareGiftNameAsc;
  if (sort === 'nearest') return compareNearestGifts;
  if (sort === 'highest_rated') return compareHighestRatedGifts;
  if (sort === 'newest') return compareNewestGifts;
  return compareRecommendedGifts;
}

// ─── Sort contract (§20.2) — Places ─────────────────────────────────────────
// Same shape as Gifts, with eligible_gift_count standing in for
// paid_non_refunded_sold_count and (per the spec's own table) NO
// created_at tie-break step — Places' Recommended chain is one field
// shorter than Gifts', quoted exactly as written, not assumed symmetric.

function compareRecommendedPlaces(a, b) {
  return (
    unratedLast(a, b) ||
    (b.rating_average ?? 0) - (a.rating_average ?? 0) ||
    (b.rating_count ?? 0) - (a.rating_count ?? 0) ||
    (b.eligible_gift_count ?? 0) - (a.eligible_gift_count ?? 0) ||
    distanceAsc(a, b) ||
    idAsc(a, b)
  );
}

function compareNearestPlaces(a, b) {
  return distanceAsc(a, b) || compareRecommendedPlaces(a, b);
}

function compareHighestRatedPlaces(a, b) {
  return (
    unratedLast(a, b) ||
    (b.rating_average ?? 0) - (a.rating_average ?? 0) ||
    (b.rating_count ?? 0) - (a.rating_count ?? 0) ||
    distanceAsc(a, b) ||
    idAsc(a, b)
  );
}

function comparePlaceNameAsc(a, b) {
  return String(a.name ?? '').toLowerCase().localeCompare(String(b.name ?? '').toLowerCase()) || idAsc(a, b);
}

function pickPlaceSortFn(sort) {
  if (sort === 'name_asc') return comparePlaceNameAsc;
  if (sort === 'nearest') return compareNearestPlaces;
  if (sort === 'highest_rated') return compareHighestRatedPlaces;
  return compareRecommendedPlaces;
}

// ─── GET /api/lg/gifts ───────────────────────────────────────────────────────

/**
 * Discover feed — published, in-window, in-stock, active-location gifts.
 * TASK 21: now supports gift_type/price filters, location/distance,
 * 3 sort modes, and tiered search — see this file's header for the
 * architecture decision behind computing all of this live, per request.
 *
 * @param {object} opts
 * @param {string} [opts.category]
 * @param {string} [opts.giftType] - 'value'|'offer', single-select
 * @param {string} [opts.search]
 * @param {number} [opts.priceMin] - cents
 * @param {number} [opts.priceMax] - cents
 * @param {number} [opts.lat]
 * @param {number} [opts.lng]
 * @param {number} [opts.radiusKm] - omit (with lat/lng given) for "25+ km", no cap
 * @param {'recommended'|'nearest'|'highest_rated'} [opts.sort]
 * @param {number} [opts.page=1]
 * @param {number} [opts.limit=20]
 */
export async function listPublishedGifts({
  categories, occasions, subcategories, excludeSubcategories, usage, giftType, search, priceMin, priceMax, lat, lng, radiusKm, region, sort = 'recommended', page = 1, limit = 20,
  // Shoppable collections (brief 1 Dec 2026, #10): only these Gifts; 'recommended' then keeps Admin's collection order (onlyGiftIds order).
  onlyGiftIds,
  kids = null, // { use } for the Kids world (controllers/lg.public.controller.js parseKidsWorld)
  kidsGiftIds: knownKidsGiftIds = null, // the Kids Set when the caller already loaded it (one eligibility read per request)
} = {}) {
  if (onlyGiftIds && !onlyGiftIds.length) return { gifts: [], page, limit, total: 0 };
  const kidsGiftIds = knownKidsGiftIds ?? (kids ? await getKidsEligibleGiftIds({ use: kids.use }) : undefined);
  const rows = [];
  if (onlyGiftIds) for (const part of chunk([...new Set(onlyGiftIds)], IN_CHUNK_SIZE)) rows.push(...(await fetchDiscoverableGiftRows({ categories, subcategories, excludeSubcategories, usage, giftType, occasions, giftIds: part, kidsGiftIds })));
  else rows.push(...(await fetchDiscoverableGiftRows({ categories, subcategories, excludeSubcategories, usage, giftType, occasions, kidsGiftIds })));

  const refPoint = resolveReferencePoint(lat, lng);
  let candidates = await applyLocationFilter(rows, refPoint, radiusKm, region, (g) => g.location?.coordinates);

  if (priceMin != null) candidates = candidates.filter((g) => g.price_cents >= priceMin);
  if (priceMax != null) candidates = candidates.filter((g) => g.price_cents <= priceMax);

  const giftIds = candidates.map((g) => g.id);
  const [ratingMap, soldCountMap] = await Promise.all([
    getRatingAggregatesForGifts(giftIds),
    getPaidNonRefundedSoldCounts(giftIds),
  ]);
  candidates = candidates.map((g) => ({
    ...g,
    rating_average: ratingMap.get(g.id)?.average ?? null,
    rating_count: ratingMap.get(g.id)?.count ?? 0,
    paid_non_refunded_sold_count: soldCountMap.get(g.id) ?? 0,
  }));

  if (search) {
    candidates = candidates
      .map((g) => ({ ...g, _searchRank: bestSearchRank([g.title_nl, g.title_en, g.location?.name], search) }))
      .filter((g) => g._searchRank !== null);
  }

  const adminOrder = onlyGiftIds && sort === 'recommended' ? new Map(onlyGiftIds.map((id, i) => [id, i])) : null;
  const sortFn = adminOrder ? (x, y) => (adminOrder.get(x.id) ?? 0) - (adminOrder.get(y.id) ?? 0) : pickGiftSortFn(sort);
  candidates.sort((a, b) => {
    if (search) {
      const rankDiff = a._searchRank - b._searchRank;
      if (rankDiff !== 0) return rankDiff;
    }
    return sortFn(a, b);
  });

  const total = candidates.length;
  const from = (page - 1) * limit;
  const gifts = candidates.slice(from, from + limit).map(({ _searchRank, location, ...rest }) => ({
    ...rest,
    location: location ? { id: location.id, slug: location.slug, name: location.name, images: location.images, city: location.city, coordinates: location.coordinates } : null,
  }));

  return { gifts, page, limit, total };
}

/**
 * Give Home V15 occasion pages: the Discover-eligible subset of `giftIds` (LIVE, purchasable, business LIVE, classified), in the
 * same card shape as listPublishedGifts. Order is left to the caller (Admin's manual order for the page).
 */
export async function listDiscoverableGiftsByIds(giftIds, { lat, lng } = {}) {
  const ids = [...new Set((giftIds ?? []).filter(Boolean))];
  const rows = [];
  for (const part of chunk(ids, IN_CHUNK_SIZE)) rows.push(...(await fetchDiscoverableGiftRows({ giftIds: part })));
  const refPoint = resolveReferencePoint(lat, lng);
  const candidates = withDistance(rows, refPoint, (g) => g.location?.coordinates);
  const found = candidates.map((g) => g.id);
  const ratingMap = await getRatingAggregatesForGifts(found);
  return candidates.map(({ location, ...rest }) => ({
    ...rest,
    rating_average: ratingMap.get(rest.id)?.average ?? null,
    rating_count: ratingMap.get(rest.id)?.count ?? 0,
    location: location ? { id: location.id, slug: location.slug, name: location.name, images: location.images, city: location.city, coordinates: location.coordinates } : null,
  }));
}

// ─── GET /api/lg/places (Part G, open question #4) ──────────────────────────

/**
 * Places list — "active Places with at least one currently discoverable
 * Gift" (§20.1), reusing fetchDiscoverableGiftRows so this eligibility rule
 * is never re-derived. When category/giftType/price filters are given,
 * `eligible_gift_count` (and therefore Place membership itself) is
 * restricted to gifts matching those filters too — §20.1: "On Places, Gift
 * type/price keep only Places with at least one eligible matching Gift."
 *
 * Deliberately does NOT call services/locations.service.js:getActiveLocations
 * — TASK 17 confirmed it pulls in LC-platform-specific joins (deals,
 * main_category, delivery-zone matching) the spec explicitly forbids
 * leaking into LocalGifts. Only its active-flag + in-memory-distance-filter
 * *pattern* is reused here, via fetchDiscoverableGiftRows/withDistance,
 * which are LG's own.
 */
export async function listPlaces({
  categories, occasions, subcategories, excludeSubcategories, usage, giftType, search, priceMin, priceMax, lat, lng, radiusKm, region, sort = 'recommended', page = 1, limit = 20,
  kids = null, // Kids world: only places with an approved Kids Gift
  kidsGiftIds: knownKidsGiftIds = null, // the Kids Set when the caller already loaded it
} = {}) {
  const kidsGiftIds = knownKidsGiftIds ?? (kids ? await getKidsEligibleGiftIds({ use: kids.use }) : undefined);
  const giftRows = await fetchDiscoverableGiftRows({ categories, subcategories, excludeSubcategories, usage, giftType, occasions, kidsGiftIds });
  let eligibleGifts = giftRows;
  if (priceMin != null) eligibleGifts = eligibleGifts.filter((g) => g.price_cents >= priceMin);
  if (priceMax != null) eligibleGifts = eligibleGifts.filter((g) => g.price_cents <= priceMax);

  const locationById = new Map();
  const eligibleCountByLocation = new Map();
  for (const g of eligibleGifts) {
    if (!g.location) continue;
    locationById.set(g.location.id, g.location);
    eligibleCountByLocation.set(g.location.id, (eligibleCountByLocation.get(g.location.id) ?? 0) + 1);
  }

  let places = [...locationById.values()].map((loc) => ({
    ...loc,
    eligible_gift_count: eligibleCountByLocation.get(loc.id) ?? 0,
  }));

  const refPoint = resolveReferencePoint(lat, lng);
  places = await applyLocationFilter(places, refPoint, radiusKm, region, (p) => p.coordinates);

  const ratingMap = await getRatingAggregatesForLocations(places.map((p) => p.id));
  places = places.map((p) => ({
    ...p,
    rating_average: ratingMap.get(p.id)?.average ?? null,
    rating_count: ratingMap.get(p.id)?.count ?? 0,
  }));

  if (search) {
    places = places
      .map((p) => ({ ...p, _searchRank: bestSearchRank([p.name], search) }))
      .filter((p) => p._searchRank !== null);
  }

  const sortFn = pickPlaceSortFn(sort);
  places.sort((a, b) => {
    if (search) {
      const rankDiff = a._searchRank - b._searchRank;
      if (rankDiff !== 0) return rankDiff;
    }
    return sortFn(a, b);
  });

  const total = places.length;
  const from = (page - 1) * limit;
  const items = places.slice(from, from + limit).map(({ _searchRank, active, ...rest }) => rest);

  return { places: items, page, limit, total };
}

// ─── Gift Detail ─────────────────────────────────────────────────────────────

/**
 * Gift Detail — a single published gift template, or null if unpublished/
 * expired/sold out (treated as not-found, same as an unknown id).
 *
 * @param {string} giftId
 * @param {object} [opts]
 * @param {number} [opts.lat] - TASK 23: optional reference point — spec §6's
 *   Gift Detail table requires "rating/distance" (confirmed against the
 *   real mock, 002/003 both show "★ 4.8 (128) • 1.2 km"). Reuses the same
 *   resolveReferencePoint/withDistance helpers listPublishedGifts already
 *   uses — not a duplicated formula (this file's own established precedent).
 * @param {number} [opts.lng]
 * @returns {Promise<object|null>}
 */
export async function getPublishedGiftById(giftId, { lat, lng, allowUnavailable = false, allowDraft = false } = {}) {
  // Gift Page V2 (migration 240): `menu_photo_id` = the Gift's optional Menu & Prijzen reference. Read without it while the column does not
  // exist yet (then it is returned as null and the Gift page keeps the original menu order).
  const read = (fields) => supabaseAdmin.from('gifts').select(fields).eq('id', giftId).maybeSingle();
  let { data, error } = await read(`${GIFT_DETAIL_FIELDS.trim()}, menu_photo_id`);
  if (error && /menu_photo_id/.test(error.message ?? '') && (error.code === '42703' || error.code === 'PGRST204' || /does not exist|schema cache/i.test(error.message ?? ''))) {
    ({ data, error } = await read(GIFT_DETAIL_FIELDS));
    if (data) data.menu_photo_id = null;
  }

  if (error) throw error;
  if (!data) return null;
  // Review 16 Oct #45: the old Flexible Voucher (no enabled amounts) is not publicly readable (only the owning business's preview,
  // allowDraft, may open it). A multi-amount Value Gift with enabled amounts (client decision 11 Nov) is.
  if (hasNoSellableAmounts(data) && !allowDraft) return null;

  // Review #16: a Gift that has never been published is never publicly readable by id - not even
  // through allow_unavailable (which exists for favorites of Gifts that WERE live). Only the
  // owning business's permission-checked preview (allowDraft) may see a draft.
  if (data.status === 'draft' && !allowDraft) return null;

  // 2026-09-07, direct user fix: this direct-lookup path checks the
  // "Business/Place is active" half of the §20.1 eligibility rule,
  // end_date, quantity limits, and category taxonomy.
  const isExpired = !!(data.end_date && new Date(data.end_date) < new Date());
  const isSoldOut = !!(data.quantity_limit != null && data.quantity_sold >= data.quantity_limit);
  const isLocationActive = data.location?.active === true;
  const isTaxonomyActive = isCategoryTaxonomyActive(data);
  const isPublished = data.status === 'published';

  // Review #10 - the consumer-facing state. Anything but LIVE can't be bought.
  const availability = consumerAvailability({ gift: data, location: data.location });
  const isAvailable = isPublished && isLocationActive && !isExpired && !isSoldOut && isTaxonomyActive && availability.state === 'live';

  let unavailabilityReason = null;
  if (!isAvailable) {
    if (availability.state === 'not_redeemable') unavailabilityReason = 'not_redeemable';
    else if (availability.state === 'stopped_for_sale' && availability.reason === 'stopped_by_admin') unavailabilityReason = 'stopped_for_sale';
    else if (isExpired) unavailabilityReason = 'expired';
    else if (isSoldOut) unavailabilityReason = 'sold_out';
    else if (!isPublished) unavailabilityReason = data.status === 'draft' ? 'draft' : 'inactive';
    else if (!isLocationActive) unavailabilityReason = 'inactive';
    else if (!isTaxonomyActive) unavailabilityReason = 'inactive';
    else unavailabilityReason = 'unavailable';
  }

  // If not available and allowUnavailable is not requested, preserve existing 404 contract
  if (!isAvailable && !allowUnavailable) return null;

  const ratingMap = await getRatingAggregatesForGifts([data.id]);
  const refPoint = resolveReferencePoint(lat, lng);
  const [withDist] = withDistance([data], refPoint, (g) => g.location?.coordinates);

  let equivalentAlternatives = [];
  if (!isAvailable) {
    equivalentAlternatives = await getEquivalentGiftAlternatives(data, refPoint);
  }

  // Review #20 — every ACTIVE attribute the Gift carries, grouped (Gift Detail).
  const attributes = await getGroupedAttributesForGifts([data.id]);

  // Review 16 Oct #38: a Value Voucher shows all the business's vouchers as amount buttons.
  const siblingVouchers = data.type === 'value' && !data.is_flexible_value ? await getSiblingVouchers(data) : [];

  // Gift Page V2 (25 Nov 2026): a Gift without its own usage_options inherits the business's Business Preferences fulfilment options (the
  // same source as the Store Page). null = none chosen or preferences not available; the Gift page then falls back to service_location.
  let businessUsageOptions = null;
  if (data.location?.id) {
    try { businessUsageOptions = await getBusinessUsageOptions(data.location.id); } catch (e) { console.error('[lg.public] business usage options unavailable:', e.message); }
  }

  // Gebruik & Contact V2.6: "Zo gebruik je jouw Gift" (methods, contact rules, public contact, online links). Never blocks the page.
  let usageGuide = null;
  if (data.location?.id) {
    try { usageGuide = await usageGuideFor(data.id, data.location.id); } catch (e) { console.error('[lg.public] usage guide unavailable:', e.message); }
  }

  // #2 (24 Nov 2026): the t.w.v. is public only once Admin verified it (same rule as the issued voucher); the verification stamp itself is not.
  const { reference_value_verified_at: _verifiedAt, together_verified_at: _togetherAt, ...publicGift } = withDist;
  return {
    ...publicGift,
    // Gift Page V2 (25 Nov 2026): "samen genieten" only for a Together classification Admin approved (not the business's own "yes")
    together_approved: data.together_eligible === 'yes' && !!data.together_verified_at,
    reference_value_cents: isReferenceValueVerified(data) ? data.reference_value_cents : null,
    business_usage_options: businessUsageOptions?.length ? businessUsageOptions : null,
    usage_guide: usageGuide,
    attributes,
    sibling_vouchers: siblingVouchers,
    availability_state: availability.state,
    rating_average: ratingMap.get(data.id)?.average ?? null,
    rating_count: ratingMap.get(data.id)?.count ?? 0,
    is_available: isAvailable,
    unavailability_reason: unavailabilityReason,
    equivalent_alternatives: equivalentAlternatives,
  };
}

/**
 * Review 16 Oct #38 - the Value Vouchers a business sells, for the amount buttons of a Value Voucher's detail page (10 / 25 / 50 / 100).
 * One entry per CREDIT amount (`value_cents`, what the recipient receives); `price_cents` is what the buyer pays and can be lower
 * (a EUR 50 credit sold for EUR 45). Only live, purchasable, non-flexible vouchers of the same business; only the standard amounts,
 * plus the amount of the voucher being viewed so it is always one of its own buttons. If a business has two vouchers with the same
 * credit amount the one being viewed wins, otherwise the first by sort order.
 */
async function getSiblingVouchers(gift) {
  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select('id, value_cents, price_cents, end_date, quantity_limit, quantity_sold, status, availability_state, sort_order, location:locations(id, active, availability_state, partner_id, partner:partners(onboarding_status, active))')
    .eq('location_id', gift.location?.id)
    .eq('type', 'value')
    .eq('status', 'published')
    .eq('is_flexible_value', false)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  const byValue = new Map();
  for (const g of data ?? []) {
    if (g.location?.active !== true) continue;
    if (consumerAvailability({ gift: g, location: g.location }).state !== 'live') continue;
    if (g.end_date && new Date(g.end_date) < new Date()) continue;
    if (g.quantity_limit != null && g.quantity_sold >= g.quantity_limit) continue;
    if (!(g.value_cents > 0) || !(g.price_cents > 0)) continue;
    if (!VALUE_GIFT_DENOMINATIONS_CENTS.includes(g.value_cents) && g.id !== gift.id) continue;
    if (!byValue.has(g.value_cents) || g.id === gift.id) byValue.set(g.value_cents, { id: g.id, value_cents: g.value_cents, price_cents: g.price_cents });
  }
  // the viewed voucher is always one of the buttons, even if it is not purchasable right now
  if (!byValue.has(gift.value_cents) && gift.value_cents > 0) byValue.set(gift.value_cents, { id: gift.id, value_cents: gift.value_cents, price_cents: gift.price_cents });
  return [...byValue.values()].sort((a, b) => a.value_cents - b.value_cents);
}

/**
 * Finds up to 4 active, published equivalent alternative gifts when a gift is unavailable.
 */
export async function getEquivalentGiftAlternatives(gift, refPoint) {
  try {
    let query = supabaseAdmin
      .from('gifts')
      .select(GIFT_CARD_FIELDS)
      .eq('status', 'published')
      .neq('id', gift.id)
      .limit(8);

    if (gift.category_label_id) {
      query = query.eq('category_label_id', gift.category_label_id);
    } else if (gift.category) {
      query = query.eq('category', gift.category);
    }

    let { data: alts, error } = await query;
    if (error || !alts || alts.length === 0) {
      const fallbackRes = await supabaseAdmin
        .from('gifts')
        .select(GIFT_CARD_FIELDS)
        .eq('status', 'published')
          .neq('id', gift.id)
        .limit(8);
      alts = fallbackRes.data || [];
    }

    const validAlts = (alts || []).filter((g) => {
      if (g.location?.active !== true) return false;
      if (consumerAvailability({ gift: g, location: g.location }).state !== 'live') return false;
      if (g.end_date && new Date(g.end_date) < new Date()) return false;
      if (g.quantity_limit != null && g.quantity_sold >= g.quantity_limit) return false;
      if (!isCategoryTaxonomyActive(g)) return false;
      return true;
    }).slice(0, 4);

    const ratingMap = await getRatingAggregatesForGifts(validAlts.map((g) => g.id));
    return withDistance(validAlts, refPoint, (g) => g.location?.coordinates).map((g) => ({
      ...g,
      rating_average: ratingMap.get(g.id)?.average ?? null,
      rating_count: ratingMap.get(g.id)?.count ?? 0,
    }));
  } catch (err) {
    console.error('[lg.public] getEquivalentGiftAlternatives error:', err);
    return [];
  }
}


/**
 * LG-scoped business page: essential location fields + its active published
 * gifts only — not the full LC location profile.
 *
 * @param {string} locationId
 * @param {object} [opts]
 * @param {number} [opts.lat] - TASK 23: optional reference point, same
 *   reasoning/reuse as getPublishedGiftById above — mock 004 shows
 *   "★ 4.8 (128) • 1.2 km" on Place Detail too.
 * @param {number} [opts.lng]
 * @returns {Promise<object|null>}
 */
export async function getLgLocationPage(locationId, { lat, lng, lang = 'nl' } = {}) {
  const LOCATION_PAGE_FIELDS = 'id, slug, name, category, main_category:main_categories(name, name_nl, slug, is_active), availability_state, description_nl, description_en, address, images, website, social_links, coordinates, contact, opening_hours, weekly_hours, timezone, image_meta, active, partner_id, partner:partners(onboarding_status, active), location_special_dates(id, date, end_date, closed, open_time, close_time, periods, note), city:cities(name), cuisine_tags, place_type, meal_times, dietary_tags, store_type, product_tags, features, experience_type, suitable_for, indoor_outdoor, service_location, menu';
  const readLocation = (fields) => supabaseAdmin
    .from('locations')
    // Pre-launch QA fix (point 43) — `category` was never selected here,
    // so the Place Detail page's own already-written `{place.category && ...}`
    // subtitle (src/app/(customer)/place/[id]/page.js) silently never
    // rendered — confirmed live via a direct GET before this fix. The plain
    // legacy `category` text column (always NOT NULL, e.g. "Eat & Drink")
    // is used, matching what that frontend line already expects (a plain
    // display string, not a structured id) and what PlaceCard.jsx's own
    // identical `place.category` line elsewhere in the app also expects.
    // Review-doc item 1 ("Store / Own Business Page") fix — the mockup's
    // place-detail screen shows descriptive tag pills (e.g. "Lekker eten",
    // "Gezellige sfeer"). Rather than inventing a new tag system, this
    // reuses the real, already-populated discover-filter columns LC's own
    // admin/partner flows already write (093/112 migrations) — just never
    // selected here before. Merged into one pill list client-side.
    .select(fields)
    .eq('id', locationId)
    .eq('active', true)
    .maybeSingle();
  // find_here_option_ids arrives with migration 222; until it is applied the page reads without it (tile 4 then stays hidden).
  // find_here_option_ids (migration 222) and google_place_id (226): read with, and without if a column is not there yet.
  let { data: location, error: locErr } = await readLocation(`${LOCATION_PAGE_FIELDS}, find_here_option_ids, google_place_id`);
  if (locErr && /google_place_id/.test(locErr.message ?? '')) ({ data: location, error: locErr } = await readLocation(`${LOCATION_PAGE_FIELDS}, find_here_option_ids`));
  if (locErr && /find_here_option_ids/.test(locErr.message ?? '')) ({ data: location, error: locErr } = await readLocation(LOCATION_PAGE_FIELDS));

  if (locErr) throw locErr;
  if (!location) return null;

  const { data: gifts, error: giftsErr } = await supabaseAdmin
    .from('gifts')
    .select(GIFT_CARD_FIELDS)
    .eq('location_id', locationId)
    .eq('status', 'published')
    .or(`end_date.is.null,end_date.gte.${now()}`)
    .order('sort_order', { ascending: true });

  if (giftsErr) throw giftsErr;

  const activeGifts = (gifts ?? []).filter(
    (g) => (g.quantity_limit == null || g.quantity_sold < g.quantity_limit) && consumerAvailability({ gift: g, location }).state === 'live'
  );

  const ratingMap = await getRatingAggregatesForLocations([locationId]);
  const refPoint = resolveReferencePoint(lat, lng);
  const [withDist] = withDistance([location], refPoint, (loc) => loc.coordinates);

  // Direct user bug fix (2026-09-15): this page showed the rating
  // average/count but never the written reviews themselves, even though
  // `gift_reviews.comment` (migration 129) has real customer text sitting
  // in it. Scoped to SUBMITTED reviews only (an un-submitted invite isn't a
  // review yet, same rule business.lg.reviews.service.js's own merchant
  // Reviews list already follows) and to only rows that actually HAVE a
  // comment (a bare rating with no text isn't something to list here —
  // it's already folded into rating_average/rating_count above). No
  // reviewer identity is exposed — matching this app's own established
  // anonymity convention (business.lg.reviews.service.js's REVIEW_FIELDS
  // never selects a customer name/id either, confirmed by reading it
  // directly), so a customer's written feedback stays visible without
  // ever being attributable to them by name.
  const { data: writtenReviews, error: reviewsErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('overall_rating, comment, submitted_at')
    .eq('location_id', locationId)
    .not('submitted_at', 'is', null)
    .not('comment', 'is', null)
    .is('hidden_at', null) // point 42 — a hidden (moderated) review must not surface on the public Place page
    .order('submitted_at', { ascending: false })
    .limit(20);
  if (reviewsErr) throw reviewsErr;

  // A4: public photos and menus are for a LIVE business only (lib/businessLive.js). The page itself stays reachable for an active location
  // so a voucher holder can still find the business.
  const live = isLocationLive(location);
  const menuFormats = live ? await getPublicMenuFormats(locationId) : [];
  const { partner: _partner, partner_id: _partnerId, image_meta: imageMeta, location_special_dates: exceptionRows, menu: _menu, main_category: mainCategory, find_here_option_ids: findHereIds, google_place_id: googlePlaceId, social_links: socialLinks, ...publicLocation } = withDist;
  const images = live ? (withDist.images ?? []) : [];
  const special_dates = upcomingExceptions(exceptionRows, getLocalNow(withDist.timezone).date);

  // Review #20 — Store Overview: every unique ACTIVE attribute across ALL of
  // this business's LIVE Gifts, grouped and de-duplicated. Derived live from
  // the Gifts themselves (never a separate Store tag list), so it updates by
  // itself when a Gift changes or goes offline.
  const attributes = await getGroupedAttributesForGifts(activeGifts.map((g) => g.id));
  const findHere = await getFindHereLabels(findHereIds);
  // Google rating of the linked listing (null when not linked / not configured / Google unavailable: the page then uses LocalGifts reviews).
  // Google profile of a linked listing: rating + up to 5 reviews (Google's maximum), plus the place id for the embedded map.
  // Client 27 Nov 2026 (items 3 + 4): one cached Google lookup gives rating, reviews and opening hours. A location without an Admin link
  // gets one cautious name + address match (lib/googlePlaces.js resolvePlaceForLocation); no match or no Google = LocalGifts data only.
  const coords = withDist.coordinates;
  // Client answer 4 (30 Nov 2026): only an automatic (clear name + address match) or Admin-approved link, never a rejected one
  // (services/googlePlaceLinks.service.js, migration 253).
  const placeIdForGoogle = await resolveStorePagePlaceId({
    id: locationId, partner_id: withDist.partner_id, name: withDist.name, address: withDist.address, city: withDist.city?.name,
    lat: coords?.lat, lng: coords?.lng, google_place_id: googlePlaceId ?? null,
  }, { language: lang });
  const google = placeIdForGoogle ? await placeStorePage(placeIdForGoogle, { language: lang }).catch(() => null) : null;
  const googleRating = google?.profile ?? null;
  // Opening hours: Google's current hours for the coming seven days, else its regular hours, else the hours saved in LocalGifts.
  const googleHours = google?.raw_hours ? normalizeGoogleHours(google.raw_hours, getLocalNow(withDist.timezone).date) : null;

  return {
    ...publicLocation,
    // Store Page category (11 Nov): the Admin-managed main category (the same source Give and Admin use), in both languages; the old
    // free-text `locations.category` is only the fallback for a business that has none yet.
    category: mainCategory?.is_active !== false && mainCategory?.name ? mainCategory.name : publicLocation.category,
    category_nl: mainCategory?.is_active !== false && mainCategory?.name ? (mainCategory.name_nl ?? mainCategory.name) : publicLocation.category,
    images,
    gallery: toGalleryPhotos(images, imageMeta),
    special_dates,
    attributes,
    rating_average: ratingMap.get(locationId)?.average ?? null,
    rating_count: ratingMap.get(locationId)?.count ?? 0,
    reviews: writtenReviews ?? [],
    gifts: activeGifts,
    has_menu: menuFormats.length > 0,
    has_menu_images: menuFormats.includes('photos'),
    find_here: findHere,
    google_rating: googleRating,
    google_place_id: placeIdForGoogle ?? null,
    // { source: 'google_current'|'google_regular'|'google_closed', weekly, days } or null (then weekly_hours / special_dates apply)
    google_hours: googleHours,
    hours_source: googleHours ? 'google' : 'localgifts',
    // Store Page refinement V2 (25 Nov 2026): "Wat je hier kunt vinden" in three business-level rows
    store_facts: await getStoreFacts(locationId, { findHere, mainCategory }),
    // Store Page Social & Website Links V1.1 (7 Dec 2026): Instagram / Facebook / Website, else the linked Google listing's own page;
    // the one list both placements (quick-info tile, "Meer over deze zaak") show
    store_links: resolveStoreLinks({ website: withDist.website, social_links: socialLinks, maps: placeIdForGoogle ? { placeId: placeIdForGoogle, googleMapsUri: google?.url ?? google?.profile?.url ?? null, name: withDist.name } : null }),
    // #3 (24 Nov 2026): the Admin-approved logo, for a LIVE business only (null until migration 239 / no logo)
    logo_url: live ? await publicLogoUrl(locationId) : null,
  };
}

/**
 * Store Page quick-info card 4 "Hier kom je voor / What you'll find". ONE MASTER 13 Nov 2026 §08: Admin manually selects and orders
 * 1-3 existing canonical offerings per business (`locations.find_here_option_ids`, migration 222) - no automatic top-3 ranking, no
 * free text. Only active offer/cuisine options are shown, in the Admin's order. Empty (or migration 222 not yet applied) = hidden.
 */
const CATEGORY_KEY_BY_SLUG = { shops: 'shops', 'eat-drink': 'eat_drink', experiences: 'experiences', 'services-care': 'services_care' };
const STORE_OPTION_ORDER = ['on_site', 'pickup', 'delivery', 'at_home'];

/**
 * Store Page refinement V2 (client 25 Nov 2026): the "Wat je hier kunt vinden" section as three business-level rows, never Gift claims:
 *   offer     the business's Admin-selected "Hier kom je voor" offers / cuisines (find_here), else its main category;
 *   features  the selected Business Preferences of the groups location & features, surroundings, accessibility and facilities;
 *   options   the selected Business Preferences fulfilment options (on_site / pickup / delivery / at_home), in that order.
 * Only selected, active values; de-duplicated; empty rows are []. `category_key` drives the category colour on the page.
 */
export async function getStoreFacts(locationId, { findHere = [], mainCategory = null } = {}) {
  const uniq = (rows) => { const seen = new Set(); return rows.filter((r) => { const k = (r.label_nl ?? r.key).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const activeCategory = mainCategory?.is_active !== false && mainCategory?.name ? mainCategory : null;
  const offer = findHere.length
    ? uniq(findHere.map((o) => ({ key: o.key, label_nl: o.label_nl, label_en: o.label_en })))
    : activeCategory ? [{ key: activeCategory.slug ?? 'category', label_nl: activeCategory.name_nl ?? activeCategory.name, label_en: activeCategory.name }] : [];
  let groups = [];
  try { ({ groups } = await getBusinessPreferences(locationId)); } catch (e) { console.error('[lg.public] business preferences unavailable:', e.message); }
  const features = uniq(groups.filter((g) => g.key !== 'fulfilment').flatMap((g) => g.options.filter((o) => o.selected)).map((o) => ({ key: o.key, label_nl: o.label_nl, label_en: o.label_en })));
  const chosen = new Set((groups.find((g) => g.key === 'fulfilment')?.options ?? []).filter((o) => o.selected).map((o) => o.key.replace(/^service\./, '')));
  const options = STORE_OPTION_ORDER.filter((k) => chosen.has(k));
  return { category_key: CATEGORY_KEY_BY_SLUG[activeCategory?.slug] ?? null, offer, features, options };
}

export async function getFindHereLabels(optionIds) {
  const ids = (optionIds ?? []).filter(Boolean).slice(0, 3);
  if (!ids.length) return [];
  const { data: opts, error } = await supabaseAdmin.from('give3_options').select('id, kind, key, label_nl, label_en').in('kind', ['offer', 'cuisine']).eq('active', true).in('id', ids);
  if (error) throw error;
  const byId = new Map((opts ?? []).map((o) => [o.id, o]));
  return ids.map((id) => byId.get(id)).filter(Boolean).map((o) => ({ key: o.key, label_nl: o.label_nl, label_en: o.label_en }));
}

// ─── Haarlem reference coordinates (Part B) ─────────────────────────────────
// Investigated, not invented: db/migrations/077_cities_coordinates.sql
// already added a real `cities.coordinates` column, and a real Haarlem row
// with real coordinates already exists in the live database (confirmed via
// direct query, 2026-09-02: lat 52.3885317, lng 4.6388048) — the task
// brief's own claim that "no Haarlem lat/lng exists anywhere in this
// codebase" was checked and found incomplete. Reading this row is a plain
// geography lookup — not the same as reusing
// services/fulfilment.service.js's resolveAreaCenter/matchDeliveryArea,
// which ARE genuinely LC-delivery-specific business logic this task
// correctly avoids; `cities` itself is a general-purpose table LG's own
// location queries already join against (`city:cities(name)`).
export async function getHaarlemReferenceCoordinates() {
  const { data, error } = await supabaseAdmin
    .from('cities')
    .select('coordinates')
    .eq('name', 'Haarlem')
    .maybeSingle();
  if (error) throw error;
  return data?.coordinates ?? null;
}

/**
 * UXUI pack §15 ("Profile") — the real city list for the new Preferences
 * screen's location picker ("Location, interests & recommendations"),
 * scoped to the one real area LG operates in today ("Haarlem & Coast" —
 * confirmed live against the `areas` table, same area the pack's own Home
 * chapter separately names: "LocalGifts should use all cities currently
 * included in Haarlem & Coast in Locals Choice"). Public (no
 * requireCustomerAuth) — same posture as every other Discover-adjacent
 * read.
 *
 * Disclosed, not silently handled: the live "Haarlem & Coast" area
 * contains a city named "Lahore" (Pakistan) with 3 real business locations
 * attached to it — a genuine data anomaly, confirmed directly, unrelated
 * to anything the client's pack asks for. Returned here as-is, not
 * filtered — this function trusts the real area/city data exactly as
 * admin has it; silently dropping a row with real locations attached would
 * hide a data issue rather than surface it. Flagged to the project owner
 * directly; not resolved in this pass.
 */
export async function getHaarlemCoastCities() {
  const { data: area, error: areaError } = await supabaseAdmin
    .from('areas')
    .select('id')
    .eq('slug', 'haarlem-coast')
    .maybeSingle();
  if (areaError) throw areaError;
  if (!area) return [];

  const { data, error } = await supabaseAdmin
    .from('cities')
    .select('id, name, slug, coordinates')
    .eq('area_id', area.id)
    .eq('is_active', true)
    .order('name', { ascending: true });
  if (error) throw error;
  return data ?? [];
}
