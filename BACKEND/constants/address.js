/**
 * constants/address.js
 *
 * Shared enums for the active-address / saved-address feature.
 * See 05_LC_Address_Requirements_NL_EN.pdf (v1.0, 5 Aug 2026).
 */

// Where the coordinates/structured fields came from. Reverse-geocoding
// itself happens on the frontend (Nominatim) — the backend only stores and
// validates what it's given.
export const ADDRESS_SOURCES = ['current_location', 'manual', 'saved'];

// Saved-address labels. "custom" requires customLabel.
export const SAVED_ADDRESS_LABEL_TYPES = ['home', 'work', 'sport', 'other', 'custom'];

// Sort weight for GET /api/customer/addresses — isDefault first (handled
// separately), then home/work/sport, then other/custom.
export const LABEL_TYPE_SORT_ORDER = {
  home: 0,
  work: 1,
  sport: 2,
  other: 3,
  custom: 3,
};
