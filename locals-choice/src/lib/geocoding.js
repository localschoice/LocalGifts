// Free Nominatim geocoding, shared by any flow that needs a structured address
// (street/houseNumber/postalCode/city/countryCode) rather than just a display
// string — e.g. anything feeding the /api/customer/active-address or
// /api/customer/addresses endpoints (see BACKEND/API_DOCS.md §36), which
// require those fields individually and a 2-letter ISO countryCode.
//
// LocationMap.jsx and FulfilmentPage.js's own lighter-weight display-only
// reverse geocode are intentionally left as-is — they only ever show text to
// the customer/vendor, never send structured fields to the backend.

const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";

// Nominatim's `address` object has no single "street" or "city" key — it
// varies by locale/administrative level, so pick the first plausible field
// for each per Nominatim's own documented fallback order.
function parseNominatimAddress(raw) {
  if (!raw || raw.error) return null;
  const a = raw.address ?? {};
  const street = a.road ?? a.pedestrian ?? a.footway ?? a.residential ?? "";
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.suburb ?? "";
  const countryCode = (a.country_code ?? "").toUpperCase();
  return {
    latitude: raw.lat != null ? parseFloat(raw.lat) : null,
    longitude: raw.lon != null ? parseFloat(raw.lon) : null,
    formattedAddress: raw.display_name ?? "",
    street,
    houseNumber: a.house_number ?? "",
    addition: null,
    postalCode: a.postcode ?? "",
    city,
    countryCode,
  };
}

// Returns a structured, editable address (no `source`/`confirmed` — the
// caller sets those once the user reviews/edits and confirms it) or null on
// failure/no match.
export async function reverseGeocodeStructured(lat, lng) {
  try {
    const res = await fetch(
      `${NOMINATIM_BASE}/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`,
      { headers: { "Accept-Language": "en" } }
    );
    const data = await res.json();
    return parseNominatimAddress(data);
  } catch {
    return null;
  }
}

// Forward-geocoding typeahead — same shape as reverseGeocodeStructured so a
// picked suggestion can go straight into the same confirm/edit state.
export async function searchAddressStructured(query) {
  try {
    const res = await fetch(
      `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=5`,
      { headers: { "Accept-Language": "en" } }
    );
    const results = await res.json();
    return (results ?? []).map((hit) => ({
      ...parseNominatimAddress(hit),
      placeId: hit.place_id,
    }));
  } catch {
    return [];
  }
}
