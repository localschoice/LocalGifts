/**
 * constants/matching.js
 *
 * Central, tunable weights for the matching service (services/matching.service.js).
 * Change these to retune ranking/notification behavior without touching logic.
 */

export const MATCHING_WEIGHTS = {
  area: 3,
  city: 2,
  category: 2,
  cuisine: 1,
  follow: 2,
  expiring: 2,
  recency: 1,
  // Ranking Preferences (customer_preferences.ranking_preferences) — see
  // RANKING_PREFERENCES in constants/discoverFilters.js. `best_value` and
  // `independent_and_local` have no weight/entry here: there's no backing
  // data yet (no price/value field, no independent-business flag), so
  // selecting them is accepted and stored but is a no-op in scoring until
  // that data exists.
  ranking_highly_rated: 2,
  ranking_new_and_interesting: 2,
  ranking_loved_by_locals: 2,
};

// Recency boost decays with age; this caps how many days out it still contributes.
export const RECENCY_HALFLIFE_DAYS = 14;

// Same idea as RECENCY_HALFLIFE_DAYS but for the "New & interesting" ranking
// preference, which decays off locations.created_at rather than a deal's
// published_at — a location "counts" as new for roughly NEW_LOCATION_
// RECENCY_HALFLIFE_DAYS * 2 days after it was added.
export const NEW_LOCATION_RECENCY_HALFLIFE_DAYS = 15;

// "Highly rated" only boosts once a location has enough ratings to be
// meaningful — avoids a single 5-star review outranking a well-reviewed 4.3.
export const HIGHLY_RATED_MIN_RATING = 4;
export const HIGHLY_RATED_MIN_COUNT = 3;

// "Loved by locals" only boosts once locations.loved_by_locals_count clears
// this floor — avoids one or two customers reaching Regular/Top Local (see
// 116_location_loved_by_locals_count.sql) reading as a location-wide signal.
export const LOVED_BY_LOCALS_MIN_COUNT = 3;

// Minimum score for an item to be included in a notification (ranking has no
// floor — anything with a positive score sorts above unmatched items).
export const NOTIFICATION_MIN_SCORE = 2;

// A Benefit is "soon-expiring" inside this many days of its end_date.
export const EXPIRING_SOON_WINDOW_DAYS = 3;
