/**
 * services/matching.service.js
 *
 * Single reusable scoring engine for both:
 *   - ranking (Home / Discover — sort locations & benefits per customer)
 *   - notifications (daily job — decide what's relevant enough to notify)
 *
 * Given a customer's preferences/follows and a Location+Benefit, returns a
 * relevance score, the reasons behind it, and whether it qualifies for a
 * notification. Weights live in constants/matching.js so they can be tuned
 * without touching this logic.
 */

import {
  MATCHING_WEIGHTS,
  RECENCY_HALFLIFE_DAYS,
  NEW_LOCATION_RECENCY_HALFLIFE_DAYS,
  HIGHLY_RATED_MIN_RATING,
  HIGHLY_RATED_MIN_COUNT,
  LOVED_BY_LOCALS_MIN_COUNT,
  NOTIFICATION_MIN_SCORE,
  EXPIRING_SOON_WINDOW_DAYS,
} from '../constants/matching.js';
import { isVisibleToCustomer, isDealEligible } from './eligibility.service.js';
import { getPreferences } from './customer.preferences.service.js';
import { getLikedIds } from './likes.service.js';
import { getActivePassForCustomer } from './claim.service.js';
import { isLocationOpenNow } from './fulfilment.service.js';

const IGNORED_CUISINE_VALUES = new Set(['other', 'no preference']);

function normalizeCuisines(names = []) {
  return (names || [])
    .map((n) => (n || '').trim().toLowerCase())
    .filter((n) => n && !IGNORED_CUISINE_VALUES.has(n));
}

function locationLabelNames(location) {
  const names = [];
  if (location?.primary_label?.name) names.push(location.primary_label.name);
  // locations.service.js flattens this to `secondary_labels`; benefits.service.js
  // leaves the raw joined shape as `location_secondary_labels` — support both.
  const secondary = location?.secondary_labels ?? (location?.location_secondary_labels ?? []).map((r) => r?.label);
  for (const label of secondary) {
    if (label?.name) names.push(label.name);
  }
  return names.map((n) => n.trim().toLowerCase());
}

function recencyScore(publishedAt, now, halflifeDays = RECENCY_HALFLIFE_DAYS) {
  if (!publishedAt) return 0;
  const ageDays = (now - new Date(publishedAt)) / (1000 * 60 * 60 * 24);
  if (ageDays < 0) return 0;
  // Simple linear decay to 0 over halflifeDays*2, floored at 0.
  const fraction = Math.max(0, 1 - ageDays / (halflifeDays * 2));
  return fraction;
}

/**
 * Scores one Location+Benefit pair for one customer.
 *
 * @param {object} params
 * @param {object} params.location   - locations row, with area/city/category/labels joined
 * @param {object} params.deal       - deals row (the Benefit)
 * @param {object} params.preferences - customer_preferences row (area_slugs, city_names, category_slugs, cuisine_names, ranking_preferences)
 * @param {Set<string>} [params.followedLocationIds] - liked/followed location ids
 * @param {Set<string>} [params.followedDealIds]      - liked deal ids
 * @param {boolean} [params.isLoggedIn]
 * @param {boolean} [params.hasActivePass]
 * @param {Date} [params.now]
 * @returns {{ score: number, reasons: string[], qualifies: boolean, qualifiesForNotification: boolean, isExpiringSoon: boolean }}
 */
export function scoreMatch({
  location,
  deal,
  preferences,
  followedLocationIds = new Set(),
  followedDealIds = new Set(),
  isLoggedIn = false,
  hasActivePass = false,
  now = new Date(),
}) {
  const reasons = [];
  let score = 0;

  const qualifies = isVisibleToCustomer(location, deal, { now, isLoggedIn, hasActivePass });
  if (!qualifies) {
    return { score: 0, reasons: [], qualifies: false, qualifiesForNotification: false, isExpiringSoon: false };
  }

  const areaSlug = location?.city?.area?.slug ?? null;
  const cityName = location?.city?.name ?? null;
  const categorySlug = location?.main_category?.slug ?? null;
  const cuisineCandidates = locationLabelNames(location);

  const prefAreaSlugs = preferences?.area_slugs ?? [];
  const prefCityNames = (preferences?.city_names ?? []).map((c) => c.toLowerCase());
  const prefCategorySlugs = preferences?.category_slugs ?? [];
  const prefCuisines = normalizeCuisines(preferences?.cuisine_names);

  if (areaSlug && prefAreaSlugs.includes(areaSlug)) {
    score += MATCHING_WEIGHTS.area;
    reasons.push('area_match');
  }
  if (cityName && prefCityNames.includes(cityName.toLowerCase())) {
    score += MATCHING_WEIGHTS.city;
    reasons.push('city_match');
  }
  if (categorySlug && prefCategorySlugs.includes(categorySlug)) {
    score += MATCHING_WEIGHTS.category;
    reasons.push('category_match');
  }
  if (prefCuisines.length && cuisineCandidates.some((c) => prefCuisines.includes(c))) {
    score += MATCHING_WEIGHTS.cuisine;
    reasons.push('cuisine_match');
  }
  if (followedLocationIds.has(location?.id) || followedDealIds.has(deal?.id)) {
    score += MATCHING_WEIGHTS.follow;
    reasons.push('followed');
  }

  // Ranking Preferences (onboarding step) — up to 3 of 5 fixed labels the
  // customer chose to say what should matter when we rank content for them.
  // `best_value` and `independent_and_local` are valid, storable choices
  // with no scoring effect yet — there's no price/value field or
  // independent-business flag on locations for them to key off (see
  // constants/matching.js MATCHING_WEIGHTS comment).
  const rankingPrefs = preferences?.ranking_preferences ?? [];
  if (rankingPrefs.includes('highly_rated')) {
    if ((location?.rating ?? 0) >= HIGHLY_RATED_MIN_RATING && (location?.rating_count ?? 0) >= HIGHLY_RATED_MIN_COUNT) {
      score += MATCHING_WEIGHTS.ranking_highly_rated;
      reasons.push('ranking_highly_rated');
    }
  }
  if (rankingPrefs.includes('loved_by_locals')) {
    if ((location?.loved_by_locals_count ?? 0) >= LOVED_BY_LOCALS_MIN_COUNT) {
      score += MATCHING_WEIGHTS.ranking_loved_by_locals;
      reasons.push('ranking_loved_by_locals');
    }
  }
  if (rankingPrefs.includes('new_and_interesting')) {
    const locationRecency = recencyScore(location?.created_at, now, NEW_LOCATION_RECENCY_HALFLIFE_DAYS);
    if (locationRecency > 0) {
      score += MATCHING_WEIGHTS.ranking_new_and_interesting * locationRecency;
      reasons.push('ranking_new_and_interesting');
    }
  }

  const isExpiringSoon =
    !!deal?.end_date &&
    (new Date(deal.end_date) - now) / (1000 * 60 * 60 * 24) <= EXPIRING_SOON_WINDOW_DAYS &&
    new Date(deal.end_date) >= now;
  if (isExpiringSoon) {
    score += MATCHING_WEIGHTS.expiring;
    reasons.push('expiring_soon');
  }

  score += MATCHING_WEIGHTS.recency * recencyScore(deal?.published_at, now);

  // A customer with no preferences set still gets a small recency-only score
  // so sorting falls back to "newest first" rather than a flat tie.
  const qualifiesForNotification =
    reasons.some((r) => r !== 'expiring_soon') || isExpiringSoon
      ? score >= NOTIFICATION_MIN_SCORE
      : false;

  return { score, reasons, qualifies: true, qualifiesForNotification, isExpiringSoon };
}

/**
 * Builds the per-customer context (preferences, follows, pass status) that
 * scoreMatch()/isVisibleToCustomer() need. Shared by the Home/Discover sort
 * path and the notification job so both build it the same way.
 */
export async function getCustomerMatchContext(customerId) {
  if (!customerId) {
    return {
      preferences: null,
      followedLocationIds: new Set(),
      followedDealIds: new Set(),
      isLoggedIn: false,
      hasActivePass: false,
    };
  }

  const [preferences, likedIds, activePass] = await Promise.all([
    getPreferences(customerId),
    getLikedIds(customerId),
    getActivePassForCustomer(customerId),
  ]);

  return {
    preferences,
    followedLocationIds: new Set(likedIds?.location_ids ?? []),
    followedDealIds: new Set(likedIds?.deal_ids ?? []),
    isLoggedIn: true,
    hasActivePass: !!activePass,
  };
}

/**
 * Scores and sorts a location's deals (highest relevance first), given an
 * already-built customer match context. Deals the customer can't currently
 * view (login/pass-gated) stay in the list — the frontend still shows them
 * blurred/locked — but sort to the bottom instead of competing on score.
 * Falls back to the existing sort_order/position ordering on ties.
 */
export function rankLocationDeals(location, deals, ctx) {
  return deals
    .map((deal, index) => ({ deal, index, match: scoreMatch({ location, deal, ...ctx }) }))
    .sort((a, b) => {
      if (a.match.qualifies !== b.match.qualifies) return a.match.qualifies ? -1 : 1;
      if (b.match.score !== a.match.score) return b.match.score - a.match.score;
      return (
        (a.deal.sort_order ?? 0) - (b.deal.sort_order ?? 0) ||
        a.deal.position - b.deal.position ||
        a.index - b.index
      );
    })
    .map(({ deal, match }) => ({ deal, match }));
}

/**
 * Given a location and the LC Home Discover filter params that were
 * actually applied on this request, returns which of them this location
 * satisfies — for the frontend's "Matches your choices: ..." checklist.
 *
 * Distinct from scoreMatch()'s reasons[]: that answers "why did we rank
 * this for you" (preference affinity, always computed); this answers "why
 * does this satisfy the filters you just set" (literal criterion matches,
 * only meaningful when filters are active). Call both and merge as needed —
 * this one is additive, not a replacement.
 *
 * @param {object} location - mapped location, expected to carry
 *   dietary_tags/cuisine_tags/place_type/meal_times and, when a distance
 *   filter was applied, the `_distanceKm` locations.service.js attaches.
 * @param {object} activeFilters - the parsed query params from the request
 * @param {string[]} [activeFilters.dietary]
 * @param {string[]} [activeFilters.cuisine]
 * @param {string[]} [activeFilters.place_type]
 * @param {string[]} [activeFilters.meal_time]
 * @param {string[]} [activeFilters.store_type]
 * @param {string[]} [activeFilters.product_tags]
 * @param {string[]} [activeFilters.features]
 * @param {string[]} [activeFilters.experience_type]
 * @param {string[]} [activeFilters.suitable_for]
 * @param {string[]} [activeFilters.indoor_outdoor]
 * @param {string[]} [activeFilters.service_location]
 * @param {number} [activeFilters.radius_km]
 * @param {Date} [now]
 * @returns {string[]} reasons, e.g. ["halal_options","within_0.4km","open_now","lc_benefit_active"]
 */
export function explainFilterMatches(location, activeFilters = {}, now = new Date()) {
  const reasons = [];
  const {
    dietary = [],
    cuisine = [],
    place_type = [],
    meal_time = [],
    store_type = [],
    product_tags = [],
    features = [],
    experience_type = [],
    suitable_for = [],
    indoor_outdoor = [],
    service_location = [],
    radius_km,
  } = activeFilters;

  for (const tag of dietary) {
    if (location.dietary_tags?.includes(tag)) reasons.push(`${tag}_options`);
  }
  for (const tag of cuisine) {
    if (location.cuisine_tags?.includes(tag)) reasons.push(`${tag}_cuisine`);
  }
  for (const type of place_type) {
    if (location.place_type?.includes(type)) reasons.push(`${type}_place`);
  }
  for (const meal of meal_time) {
    if (location.meal_times?.includes(meal)) reasons.push(`${meal}_available`);
  }
  for (const type of store_type) {
    if (location.store_type?.includes(type)) reasons.push(`${type}_store`);
  }
  for (const tag of product_tags) {
    if (location.product_tags?.includes(tag)) reasons.push(`${tag}_product`);
  }
  for (const feature of features) {
    if (location.features?.includes(feature)) reasons.push(`${feature}_feature`);
  }
  for (const type of experience_type) {
    if (location.experience_type?.includes(type)) reasons.push(`${type}_experience`);
  }
  for (const audience of suitable_for) {
    if (location.suitable_for?.includes(audience)) reasons.push(`suitable_for_${audience}`);
  }
  for (const value of indoor_outdoor) {
    if (location.indoor_outdoor?.includes(value)) reasons.push(`${value}_venue`);
  }
  for (const value of service_location) {
    if (location.service_location?.includes(value)) reasons.push(`${value}_service`);
  }
  if (radius_km != null && location._distanceKm != null) {
    reasons.push(`within_${location._distanceKm}km`);
  }
  if (isLocationOpenNow(location, now)) {
    reasons.push('open_now');
  }
  if ((location.deals ?? []).some((d) => isDealEligible(d, { now }))) {
    reasons.push('lc_benefit_active');
  }

  return reasons;
}
