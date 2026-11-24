/**
 * Labels for the discover-filter tag columns on `locations`
 * (cuisine_tags/place_type/meal_times/dietary_tags/store_type/product_tags/
 * features/experience_type/suitable_for/indoor_outdoor/service_location —
 * BACKEND/constants/discoverFilters.js). Bounded vocabularies get a proper
 * label; free-text columns (cuisine_tags, product_tags, dietary_tags) are
 * admin/partner-entered strings with no fixed set to map, so they're just
 * title-cased.
 *
 * Review-doc item 1 ("Store / Own Business Page") — these columns already
 * exist and are populated for LC's own Discover filter bar; this maps them
 * to the tag pill row on the LG place-detail page (mockup screen 3).
 */

const BOUNDED_LABELS = {
  // place_type
  restaurant: 'Restaurant',
  cafe: 'Café',
  bar: 'Bar',
  bakery: 'Bakery',
  takeaway: 'Takeaway',
  experience: 'Experience',
  service: 'Service',
  // meal_times
  breakfast: 'Breakfast',
  brunch: 'Brunch',
  lunch: 'Lunch',
  dinner: 'Dinner',
  drinks: 'Drinks',
  // store_type
  supermarket: 'Supermarket',
  butcher: 'Butcher',
  deli: 'Deli',
  farm_shop: 'Farm shop',
  specialty: 'Specialty',
  // features
  terrace: 'Terrace',
  parking: 'Parking',
  wheelchair_accessible: 'Wheelchair accessible',
  outdoor_seating: 'Outdoor seating',
  pet_friendly: 'Pet friendly',
  // experience_type
  workshop: 'Workshop',
  tour: 'Tour',
  class: 'Class',
  event: 'Event',
  performance: 'Performance',
  exhibition: 'Exhibition',
  // suitable_for
  adults: 'Adults',
  families: 'Families',
  kids: 'Kids',
  groups: 'Groups',
  // indoor_outdoor
  indoor: 'Indoor',
  outdoor: 'Outdoor',
  // service_location
  at_business: 'At the business',
  at_home: 'At home',
};

function titleCase(str) {
  return str
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/** @param {string} tag */
export function formatLocationTag(tag) {
  return BOUNDED_LABELS[tag] ?? titleCase(tag);
}

const TAG_FIELDS = [
  'cuisine_tags',
  'place_type',
  'meal_times',
  'dietary_tags',
  'store_type',
  'product_tags',
  'features',
  'experience_type',
  'suitable_for',
  'indoor_outdoor',
  'service_location',
];

/**
 * Merges every tag array on a location/place object into one deduplicated,
 * labeled list for display as pills.
 * @param {object} place
 * @returns {string[]}
 */
export function collectLocationTagLabels(place) {
  const seen = new Set();
  const labels = [];
  for (const field of TAG_FIELDS) {
    for (const tag of place?.[field] ?? []) {
      const label = formatLocationTag(tag);
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
  }
  return labels;
}
