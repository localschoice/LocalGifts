import { Utensils, Coffee, Sun, Bike, Users, TreePine, CalendarDays, Home as HomeIcon, Gift, Sprout, Award } from "lucide-react";

// Discover flow — Filters modal option sets + "why matched" reasoning copy.
// See the LC Home review doc's Filtering spec + the backend brief for
// GET /api/locations' cuisine/place_type/meal_time/dietary/why_matched contract.

// Fixed enum per the backend brief — invalid values 400 there, so this list must
// stay in sync with it.
export const PLACE_TYPE_OPTIONS = [
  { key: "restaurant", label: { en: "Restaurant", nl: "Restaurant" } },
  { key: "cafe", label: { en: "Café", nl: "Café" } },
  { key: "bar", label: { en: "Bar", nl: "Bar" } },
  { key: "bakery", label: { en: "Bakery", nl: "Bakkerij" } },
  { key: "takeaway", label: { en: "Takeaway", nl: "Afhalen" } },
  { key: "experience", label: { en: "Experience", nl: "Experience" } },
  { key: "service", label: { en: "Service", nl: "Dienst" } },
];

// Fixed enum per the backend brief.
export const MEAL_TIME_OPTIONS = [
  { key: "breakfast", label: { en: "Breakfast", nl: "Ontbijt" } },
  { key: "brunch", label: { en: "Brunch", nl: "Brunch" } },
  { key: "lunch", label: { en: "Lunch", nl: "Lunch" } },
  { key: "dinner", label: { en: "Dinner", nl: "Diner" } },
  { key: "drinks", label: { en: "Drinks", nl: "Drankjes" } },
];

// Cuisine is free-text server-side too (no fixed list) — this is a sensible starting
// chip set matching the LC Home review doc's mockup; "More" reveals the rest. Distinct
// from the existing per-category "Type" subcategory chips (admin-managed, category_labels)
// already in Locations.js — this is the new `cuisine` API dimension.
export const CUISINE_OPTIONS = [
  { key: "italian", label: { en: "Italian", nl: "Italiaans" } },
  { key: "asian", label: { en: "Asian", nl: "Aziatisch" } },
  { key: "mediterranean", label: { en: "Mediterranean", nl: "Mediterraan" } },
  { key: "german", label: { en: "German", nl: "Duits" } },
  { key: "turkish", label: { en: "Turkish", nl: "Turks" } },
  { key: "indian", label: { en: "Indian", nl: "Indiaas" } },
  { key: "french", label: { en: "French", nl: "Frans" } },
  { key: "dutch", label: { en: "Dutch", nl: "Nederlands" } },
];

// Dietary/allergen tags are free-text server-side (sourced from menu allergen
// tags, no fixed list) — this is just a sensible starting chip set matching the
// LC Home review doc's mockup; "More" reveals the rest.
export const DIETARY_TAG_OPTIONS = [
  { key: "vegetarian", label: { en: "Vegetarian", nl: "Vegetarisch" } },
  { key: "vegan", label: { en: "Vegan", nl: "Veganistisch" } },
  { key: "halal", label: { en: "Halal", nl: "Halal" } },
  { key: "gluten_free", label: { en: "Gluten-free", nl: "Glutenvrij" } },
  { key: "nut_free", label: { en: "Nut-free", nl: "Notenvrij" } },
  { key: "dairy_free", label: { en: "Dairy-free", nl: "Zuivelvrij" } },
];

// ── Groceries / Experiences / Services — added by migration 112
// (BACKEND/db/migrations/112_groceries_experiences_services_discover_tags.sql),
// same app-validated text[] convention as place_type/meal_time above (fixed
// enum, invalid values 400) vs cuisine/dietary (free text, starter set only).
// See docs/BACKEND_BRIEF_adaptive_filters.md for what's still intentionally
// missing (booking/availability/price — no real data to back them yet).

// Fixed enum — Groceries only.
export const STORE_TYPE_OPTIONS = [
  { key: "supermarket", label: { en: "Supermarket", nl: "Supermarkt" } },
  { key: "butcher", label: { en: "Butcher", nl: "Slager" } },
  { key: "bakery", label: { en: "Bakery", nl: "Bakkerij" } },
  { key: "deli", label: { en: "Deli", nl: "Delicatessenzaak" } },
  { key: "farm_shop", label: { en: "Farm shop", nl: "Boerderijwinkel" } },
  { key: "specialty", label: { en: "Specialty", nl: "Speciaalzaak" } },
];

// Free text — Groceries only. No fixed list server-side; starter chip set only.
export const PRODUCT_TAG_OPTIONS = [
  { key: "organic", label: { en: "Organic", nl: "Biologisch" } },
  { key: "local_produce", label: { en: "Local produce", nl: "Lokale producten" } },
  { key: "bread", label: { en: "Bread", nl: "Brood" } },
  { key: "meat", label: { en: "Meat", nl: "Vlees" } },
  { key: "dairy", label: { en: "Dairy", nl: "Zuivel" } },
  { key: "wine", label: { en: "Wine", nl: "Wijn" } },
];

// Fixed enum, cross-category — shown regardless of the active category, since a
// feature like "terrace" or "wheelchair accessible" is equally meaningful for
// Eat & Drink, Groceries, Experiences or Services.
export const FEATURES_OPTIONS = [
  { key: "terrace", label: { en: "Terrace", nl: "Terras" } },
  { key: "parking", label: { en: "Parking", nl: "Parkeren" } },
  { key: "wheelchair_accessible", label: { en: "Wheelchair accessible", nl: "Rolstoeltoegankelijk" } },
  { key: "outdoor_seating", label: { en: "Outdoor seating", nl: "Buitenzitplaatsen" } },
  { key: "pet_friendly", label: { en: "Pet friendly", nl: "Huisdiervriendelijk" } },
];

// Fixed enum — Experiences only.
export const EXPERIENCE_TYPE_OPTIONS = [
  { key: "workshop", label: { en: "Workshop", nl: "Workshop" } },
  { key: "tour", label: { en: "Tour", nl: "Rondleiding" } },
  { key: "class", label: { en: "Class", nl: "Cursus" } },
  { key: "event", label: { en: "Event", nl: "Evenement" } },
  { key: "performance", label: { en: "Performance", nl: "Optreden" } },
  { key: "exhibition", label: { en: "Exhibition", nl: "Tentoonstelling" } },
];

// Fixed enum — Experiences only.
export const SUITABLE_FOR_OPTIONS = [
  { key: "adults", label: { en: "Adults", nl: "Volwassenen" } },
  { key: "families", label: { en: "Families", nl: "Gezinnen" } },
  { key: "kids", label: { en: "Kids", nl: "Kinderen" } },
  { key: "groups", label: { en: "Groups", nl: "Groepen" } },
];

// Fixed enum — Experiences only. No separate "both" value — selecting both chips
// sends both tags (matches the backend's array-overlap design).
export const INDOOR_OUTDOOR_OPTIONS = [
  { key: "indoor", label: { en: "Indoor", nl: "Binnen" } },
  { key: "outdoor", label: { en: "Outdoor", nl: "Buiten" } },
];

// Fixed enum — Services only. Same both-is-two-tags pattern as indoor/outdoor.
export const SERVICE_LOCATION_OPTIONS = [
  { key: "at_business", label: { en: "At the business", nl: "Bij het bedrijf" } },
  { key: "at_home", label: { en: "At home", nl: "Bij jou thuis" } },
];

// "Smart for you" — per-category shortcut chips (UI contract's "Slim voor jou" row).
// Each one just toggles an *existing* canonical field — never new hidden state, per
// the brief's own rule ("Smart for you chips write into these canonical fields").
// `field` keys into FiltersModal's own fieldMap (see FiltersModal.js) — `value` is the
// array entry toggled for multi-select fields; boolean/date fields omit `value` and
// are handled as special cases (see FiltersModal.js's handleSmartChipClick).
//
// Groceries' mockup also lists "Fresh" — dropped here, no backing product tag exists
// yet (only organic/local_produce/bread/meat/dairy/wine, see PRODUCT_TAG_OPTIONS above)
// and inventing one would misrepresent it as real, same reasoning as Price/booking.
// Services' mockup lists "Walk-in" — also dropped, no availability data exists (see
// docs/BACKEND_BRIEF_adaptive_filters.md §"Booking method/availability").
export const SMART_CHIPS_BY_CATEGORY = {
  eatDrink: [
    { key: "lunch", icon: Utensils, label: { en: "Lunch", nl: "Lunch" }, field: "mealTime", value: "lunch" },
    { key: "coffee", icon: Coffee, label: { en: "Coffee", nl: "Koffie" }, field: "placeType", value: "cafe" },
    { key: "terrace", icon: Sun, label: { en: "Terrace", nl: "Terras" }, field: "features", value: "terrace" },
    { key: "delivery", icon: Bike, label: { en: "Delivery", nl: "Bezorgen" }, field: "fulfilment", value: "delivery" },
  ],
  groceries: [
    { key: "local", icon: Sprout, label: { en: "Local", nl: "Lokaal" }, field: "productTags", value: "local_produce" },
    { key: "specialty", icon: Award, label: { en: "Specialty", nl: "Speciaalzaak" }, field: "storeType", value: "specialty" },
    { key: "delivery", icon: Bike, label: { en: "Delivery", nl: "Bezorgen" }, field: "fulfilment", value: "delivery" },
  ],
  experiences: [
    { key: "today", icon: CalendarDays, label: { en: "Today", nl: "Vandaag" }, field: "visitDateToday" },
    { key: "this_weekend", icon: CalendarDays, label: { en: "This weekend", nl: "Dit weekend" }, field: "visitDateWeekend" },
    { key: "with_kids", icon: Users, label: { en: "With kids", nl: "Met kinderen" }, field: "suitableFor", value: "kids" },
    { key: "outdoor", icon: TreePine, label: { en: "Outdoor", nl: "Buiten" }, field: "indoorOutdoor", value: "outdoor" },
  ],
  services: [
    { key: "today", icon: CalendarDays, label: { en: "Today", nl: "Vandaag" }, field: "visitDateToday" },
    { key: "at_home", icon: HomeIcon, label: { en: "At home", nl: "Aan huis" }, field: "serviceLocation", value: "at_home" },
    { key: "lc_benefit", icon: Gift, label: { en: "LC Benefit", nl: "LC Voordeel" }, field: "lcBenefit" },
  ],
};

// "Let it once, use it always" — Discover flow reads these three enums back from
// GET /api/customer/preferences (see the backend brief); invalid values 400 there.
// Shared by DietaryPreferenceFields/DiscoverPreferenceFields (Settings > Preferences
// and onboarding step 2 — Personal Preferences).
export const DIETARY_MODE_OPTIONS = [
  { value: "always_apply", label: { en: "Always apply", nl: "Altijd toepassen" } },
  { value: "apply_for_you", label: { en: "Apply when I use “For you”", nl: "Toepassen bij “Voor jou”" } },
  { value: "do_not_apply", label: { en: "Do not apply", nl: "Niet toepassen" } },
];
export const FULFILMENT_PREF_OPTIONS = [
  { value: "no_preference", label: { en: "No preference", nl: "Geen voorkeur" } },
  { value: "delivery", label: { en: "Delivery", nl: "Bezorging" } },
  { value: "pickup", label: { en: "Pickup", nl: "Afhalen" } },
];
export const TABLE_RESERVATION_OPTIONS = [
  { value: "no_preference", label: { en: "No preference", nl: "Geen voorkeur" } },
  { value: "required", label: { en: "Required", nl: "Vereist" } },
  { value: "preferred", label: { en: "Preferred", nl: "Voorkeur" } },
  { value: "not_needed", label: { en: "Not needed", nl: "Niet nodig" } },
];

// Distance slider steps (km) — the backend accepts an arbitrary radius_km value,
// these are just the marked stops on the slider per the mockup.
export const DISTANCE_SLIDER_STEPS = [1, 3, 5, 10, 25];

// One step past the last preset represents "no distance limit" on the slider UI —
// dragged there, `distanceKm` state becomes null.
export const DISTANCE_SLIDER_UNLIMITED = DISTANCE_SLIDER_STEPS[DISTANCE_SLIDER_STEPS.length - 1] + 1;

// What "no distance limit" actually sends as radius_km once lat/lng are included in
// the request. Per the backend brief, omitting radius_km entirely does NOT mean
// unlimited — the server falls back to the customer's saved distance_preference_km
// in that case, silently re-capping results. An explicit, effectively-planet-sized
// radius is the only way to truly say "don't filter by distance" while lat/lng are
// still sent (which is what unlocks each location's distance_km/why_matched fields).
export const DISTANCE_UNLIMITED_RADIUS_KM = 20000;

// "Choose date & time" is a soft opening-hours check, not a live booking guarantee
// — copy anywhere referencing it should stay in these terms ("Open at your chosen
// time"), never imply a confirmed reservation.
export const WHEN_OPTIONS = {
  open_now: { en: "Open now", nl: "Nu open" },
  today: { en: "Today", nl: "Vandaag" },
  choose: { en: "Choose date & time", nl: "Kies datum & tijd" },
};

// GET /api/locations' `why_matched` entries are opaque keys, not display strings —
// this maps each shape to bilingual copy. Suffix-pattern keys (cuisine/place/
// available/options/km) are resolved via resolveWhyMatchedLabel below rather than
// enumerated one-by-one, since the tag/cuisine/place_type/meal_time portion is
// open-ended.
const WHY_MATCHED_STATIC = {
  open_now: { en: "Open now", nl: "Nu open" },
  lc_benefit_active: { en: "LC Benefit active", nl: "LC Benefit actief" },
};

const titleCase = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Combined key -> bilingual label lookup across every fixed/starter option set above —
// `why_matched` reason keys carry raw tag values (e.g. "organic", "at_home"), and
// titleCase()-ing them loses the NL translation entirely for anything we already have
// a real label for (PRODUCT_TAG_OPTIONS/FEATURES_OPTIONS/etc. are bilingual; the raw
// tag itself never is). Free-text values with no matching option (e.g. an arbitrary
// cuisine not in the starter set) still fall back to titleCase in localizeTag below.
const OPTION_LABEL_BY_KEY = Object.fromEntries(
  [
    PLACE_TYPE_OPTIONS, MEAL_TIME_OPTIONS, CUISINE_OPTIONS, DIETARY_TAG_OPTIONS,
    STORE_TYPE_OPTIONS, PRODUCT_TAG_OPTIONS, FEATURES_OPTIONS, EXPERIENCE_TYPE_OPTIONS,
    SUITABLE_FOR_OPTIONS, INDOOR_OUTDOOR_OPTIONS, SERVICE_LOCATION_OPTIONS,
  ]
    .flat()
    .map((opt) => [opt.key, opt.label]),
);

// Resolves one raw tag value (e.g. "organic", "at_home") to display text for the
// given locale — a known option's real bilingual label if we have one, else a
// title-cased version of the raw value itself.
const localizeTag = (rawTag, locale) => {
  const label = OPTION_LABEL_BY_KEY[rawTag.toLowerCase().replace(/ /g, "_")];
  return label ? (label[locale] ?? label.en) : titleCase(rawTag);
};

// Resolves one `why_matched` reason key to display copy for the given locale.
// Reason shapes (see backend brief):
//   <tag>_options      → "<Tag> options available"
//   <cuisine>_cuisine   → "<Cuisine> cuisine"
//   <place_type>_place  → "<Place type> place"
//   <meal_time>_available → "<Meal time> available"
//   within_<n>km        → "Within <n> km"
//   open_now / lc_benefit_active → static copy above
//
// Migration 112 dimensions (matching.service.js#explainFilterMatches,
// BACKEND/services/matching.service.js:251-270) — confirmed exact shapes:
//   <value>_store       (store_type)       → "<Value> store"
//   <value>_product     (product_tags)     → "<Value>"
//   <value>_feature     (features)         → "<Value>"
//   <value>_experience  (experience_type)  → "<Value> experience"
//   <value>_venue       (indoor_outdoor)   → "<Value> venue"
//   <value>_service     (service_location) → "<Value>"
//   suitable_for_<value> (suitable_for)    — PREFIX, not suffix, unlike every
//     other dimension here — → "Suitable for <value>". Checked before the
//     suffix loop below since a suffix-only scan would never match it.
export function resolveWhyMatchedLabel(reasonKey, locale) {
  if (WHY_MATCHED_STATIC[reasonKey]) {
    const entry = WHY_MATCHED_STATIC[reasonKey];
    return entry[locale] ?? entry.en;
  }
  const withinMatch = reasonKey.match(/^within_(.+)km$/);
  if (withinMatch) {
    const km = withinMatch[1];
    return locale === "nl" ? `Binnen ${km} km` : `Within ${km} km`;
  }
  if (reasonKey.startsWith("suitable_for_")) {
    const tag = localizeTag(reasonKey.slice("suitable_for_".length), locale);
    return locale === "nl" ? `Geschikt voor ${tag}` : `Suitable for ${tag}`;
  }
  const suffixMap = [
    { suffix: "_options", en: (tag) => `${tag} options available`, nl: (tag) => `${tag} opties beschikbaar` },
    { suffix: "_cuisine", en: (tag) => `${tag} cuisine`, nl: (tag) => `${tag} keuken` },
    { suffix: "_place", en: (tag) => `${tag} place`, nl: (tag) => `${tag} plek` },
    { suffix: "_available", en: (tag) => `${tag} available`, nl: (tag) => `${tag} beschikbaar` },
    { suffix: "_store", en: (tag) => `${tag} store`, nl: (tag) => `${tag} winkel` },
    { suffix: "_product", en: (tag) => tag, nl: (tag) => tag },
    { suffix: "_feature", en: (tag) => tag, nl: (tag) => tag },
    { suffix: "_experience", en: (tag) => `${tag} experience`, nl: (tag) => `${tag} ervaring` },
    { suffix: "_venue", en: (tag) => `${tag} venue`, nl: (tag) => `${tag} locatie` },
    { suffix: "_service", en: (tag) => tag, nl: (tag) => tag },
  ];
  for (const { suffix, en, nl } of suffixMap) {
    if (reasonKey.endsWith(suffix)) {
      const tag = localizeTag(reasonKey.slice(0, -suffix.length), locale);
      return locale === "nl" ? nl(tag) : en(tag);
    }
  }
  // Unknown shape (future backend addition) — fall back to a readable version of
  // the raw key rather than hiding it entirely.
  return titleCase(reasonKey);
}
