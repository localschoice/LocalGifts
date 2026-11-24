/**
 * constants/discoverFilters.js
 *
 * Single source of truth for LC Home Discover's bounded filter vocabularies
 * (locations.place_type / locations.meal_times / ...) and the customer
 * preference enums that mirror them (dietary apply-mode, fulfilment/table-
 * reservation preference). Change values here — nowhere else — to add a new
 * option.
 */

/** Closed vocabulary for locations.place_type. */
export const PLACE_TYPES = ['restaurant', 'cafe', 'bar', 'bakery', 'takeaway', 'experience', 'service'];

/** Closed vocabulary for locations.meal_times. */
export const MEAL_TIMES = ['breakfast', 'brunch', 'lunch', 'dinner', 'drinks'];

/** Closed vocabulary for locations.store_type (Groceries). */
export const STORE_TYPES = ['supermarket', 'butcher', 'bakery', 'deli', 'farm_shop', 'specialty'];

/**
 * Closed vocabulary for locations.features — cross-category amenities, not
 * gated to Groceries even though that's the category the brief scoped it to.
 */
export const FEATURES = ['terrace', 'parking', 'wheelchair_accessible', 'outdoor_seating', 'pet_friendly'];

/** Closed vocabulary for locations.experience_type (Experiences). */
export const EXPERIENCE_TYPES = ['workshop', 'tour', 'class', 'event', 'performance', 'exhibition'];

/** Closed vocabulary for locations.suitable_for (Experiences). */
export const SUITABLE_FOR = ['adults', 'families', 'kids', 'groups'];

/**
 * Closed vocabulary for locations.indoor_outdoor (Experiences). Modeled as a
 * tag set rather than a single 'indoor'|'outdoor'|'both' enum so a venue
 * offering both isn't a special case — it just carries both tags, same as
 * every other array-overlap dimension here.
 */
export const INDOOR_OUTDOOR = ['indoor', 'outdoor'];

/**
 * Closed vocabulary for locations.service_location (Services) — where the
 * service is delivered. Same both-is-just-two-tags reasoning as INDOOR_OUTDOOR.
 */
export const SERVICE_LOCATION = ['at_business', 'at_home'];

/** Per-tag apply-mode for customer_preferences.dietary_preferences entries. */
export const DIETARY_MODES = ['always_apply', 'apply_for_you', 'do_not_apply'];

/** customer_preferences.fulfilment_preference. */
export const FULFILMENT_PREFERENCES = ['delivery', 'pickup', 'no_preference'];

/** customer_preferences.table_reservation_preference. */
export const TABLE_RESERVATION_PREFERENCES = ['required', 'preferred', 'not_needed', 'no_preference'];

/**
 * Closed vocabulary for customer_preferences.ranking_preferences — the
 * Preferences Onboarding "Ranking Preferences" step. Customer picks up to
 * MAX_RANKING_PREFERENCES of these; feeds services/matching.service.js.
 *
 * NAMING NOTE: this "ranking" is content ranking (which deals/locations to
 * show a customer) — unrelated to Module D's customer-loyalty "Rank" per
 * Member x Location (see engagement.service.js / 113_member_location_
 * relationships.sql). Same word, two different concepts.
 */
export const RANKING_PREFERENCES = [
  'highly_rated',
  'loved_by_locals',
  'best_value',
  'new_and_interesting',
  'independent_and_local',
];

/** Max number of RANKING_PREFERENCES a customer may select at once. */
export const MAX_RANKING_PREFERENCES = 3;

/**
 * Throws if any value in `values` isn't in `allowed`. Used to validate
 * multi-select filter/preference fields before they reach the DB.
 * @param {string[]} values
 * @param {string[]} allowed
 * @param {string} label - field name, used in the thrown message
 */
export function assertValidValues(values, allowed, label) {
  const invalid = (values ?? []).filter((v) => !allowed.includes(v));
  if (invalid.length > 0) {
    throw new Error(`${label}: invalid value(s) ${invalid.join(', ')} — must be one of ${allowed.join(', ')}`);
  }
}
