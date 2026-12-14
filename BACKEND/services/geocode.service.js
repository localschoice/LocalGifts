/**
 * services/geocode.service.js
 *
 * Direct user request (2026-09-07): the business self-registration form's
 * address field should be picked on a real Leaflet map (search + a real
 * marker), saving the full address text AND coordinates — not a plain
 * text input. TASK 39 (independent geocoding backfill for the 65/72
 * existing locations still missing coordinates) is still explicitly
 * blocked on the client's own undecided provider — this is a narrower,
 * separate thing: a live, interactive address picker for THIS ONE new
 * form, not the batch backfill job. Nominatim (OpenStreetMap's own free
 * geocoding API, no API key) is the natural pairing with Leaflet (both
 * OSM-ecosystem, already the client's own confirmed choice for map
 * *display*) — used here as a real, working default, not a guess dressed
 * up as a decision; TASK 39's own provider choice can still differ later
 * without this needing to change (this is a thin, swappable proxy).
 *
 * A thin SERVER-SIDE proxy, not a direct client-side call to Nominatim,
 * for two real reasons: (1) Nominatim's own usage policy requires a real,
 * identifying `User-Agent` header, which only a server can set (browsers
 * silently override any `User-Agent` a page tries to set); (2) keeps the
 * search/reverse calls easy to rate-limit/cache server-side later without
 * a frontend redeploy.
 */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const USER_AGENT = 'LocalGifts/1.0 (https://local-gifts.vercel.app)';

/**
 * @param {string} query
 * @returns {Promise<{ label: string, lat: number, lng: number }[]>}
 */
export async function searchAddress(query) {
  const url = `${NOMINATIM_BASE}/search?format=jsonv2&addressdetails=0&limit=5&countrycodes=nl&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Nominatim search failed: ${res.status}`);
  const data = await res.json();
  return data.map((row) => ({
    label: row.display_name,
    lat: Number(row.lat),
    lng: Number(row.lon),
  }));
}

/**
 * Direct user request (2026-09-10): "Current location" (Discover) / "Near
 * me" (Give) used to keep showing the plain FALLBACK city label ("Haarlem")
 * after a successful geolocation grant — real lat/lng were captured (see
 * `useGeolocation.js`) but nothing ever turned them into a real address for
 * DISPLAY, so the UI looked like geolocation had silently done nothing.
 * `reverseGeocode()` already existed (this file, used by the self-
 * registration map picker) but returned Nominatim's raw `display_name` —
 * a long, comma-heavy string ("Kruisweg 70, Haarlem, Noord-Holland,
 * Nederland, 2011 LE, Nederland") not fit for a compact location pill.
 * Now requests `addressdetails=1` and builds the exact short form asked
 * for — "{street} {house_number}, {postcode} {city}" — falling back to
 * "{street}, {city}" (or the street/city alone) when a component is
 * missing, and only to the raw `display_name` if address parsing fails
 * entirely. Distance/results were already computed from the real lat/lng
 * the whole time (`referencePoint.lat/lng`, never the label) — this only
 * fixes what's DISPLAYED, not the underlying calculation.
 * @param {number} lat
 * @param {number} lng
 * @returns {Promise<{ label: string, lat: number, lng: number }>}
 */
export async function reverseGeocode(lat, lng) {
  const { label } = await reverseGeocodeDetails(lat, lng);
  return { label, lat, lng };
}

/**
 * Same lookup as reverseGeocode, plus the separate parts a stored business address needs (Admin "correct address", 14 Dec 2026):
 * `label` "Kruisweg 70, 2011 LE Haarlem", `postcode` "2011 LE" (Dutch format normalised, or null) and the place name.
 */
export async function reverseGeocodeDetails(lat, lng) {
  const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Nominatim reverse failed: ${res.status}`);
  const data = await res.json();
  const a = data.address ?? {};
  const label = formatReverseGeocodeLabel(a) ?? data.display_name ?? `${lat}, ${lng}`;
  return { label, postcode: normalisePostcode(a.postcode), city: a.city || a.town || a.village || a.municipality || null };
}

/** "2011le" / "2011 LE" -> "2011 LE"; anything that is not a Dutch postcode is returned trimmed, empty -> null. */
export function normalisePostcode(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const m = raw.match(/^(\d{4})\s?([a-zA-Z]{2})$/);
  return m ? `${m[1]} ${m[2].toUpperCase()}` : raw;
}

/** First Dutch postcode inside a free-text address ("Grote Houtstraat 23, 2011 SB Haarlem" -> "2011 SB"), or null. */
export function postcodeFromText(text) {
  const m = String(text ?? '').match(/\b(\d{4})\s?([A-Z]{2})\b/);
  return m ? `${m[1]} ${m[2]}` : null;
}

/**
 * Builds a compact "street housenumber, postcode city" label from
 * Nominatim's structured `address` object — the exact format requested:
 * "Kruisweg 70, 2011 LE Haarlem". Degrades gracefully when a component is
 * missing (a real, common case — plenty of real points resolve to a road
 * with no house number, or no postcode) rather than showing an empty/
 * malformed string; returns `null` (not a guess) when there isn't even a
 * street+city pair to fall back to, so the caller uses the raw
 * `display_name` instead of nothing.
 */
function formatReverseGeocodeLabel(address) {
  if (!address) return null;
  const city = address.city || address.town || address.village || address.municipality || address.county;
  const street = address.road || address.pedestrian || address.footway;
  const houseNumber = address.house_number;
  const postcode = address.postcode;

  if (street && city) {
    const streetLine = houseNumber ? `${street} ${houseNumber}` : street;
    return postcode ? `${streetLine}, ${postcode} ${city}` : `${streetLine}, ${city}`;
  }
  return city || street || null;
}
