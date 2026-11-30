/**
 * services/cityResolver.service.js
 *
 * 2026-09-07, direct user bug report: `locations.city_id` was showing
 * empty on the business profile page for self-registered businesses —
 * confirmed a real, genuine data gap (not a display bug like `category`
 * was): `registerBusiness()` never set it, and the old free-text
 * `locations.city` column it might otherwise have used was already
 * dropped by `066_drop_legacy_city_text.sql` (confirmed directly, not
 * assumed) — there's no fallback column to read here the way `category`
 * had one.
 *
 * Fix: resolve the nearest real, active `cities` row from a location's own
 * `coordinates` — reusing `haversineKm` (services/fulfilment.service.js,
 * the SAME distance formula TASK 21's Discover/Nearest-sort work already
 * established, not a duplicated one). Only 8 real city rows exist in this
 * database (confirmed live), each with real coordinates — a simple
 * nearest-match over 8 candidates needs no spatial index/PostGIS, matching
 * this project's own consistent "in-memory is the right call at this
 * scale" precedent (services/lg.public.service.js's own distance filter).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { haversineKm } from './fulfilment.service.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

// Client doc "LG - Review" point 7 ("Incorrect City Display") — real bug
// found live: only 8 active `cities` rows exist, all a tight cluster around
// Haarlem/Zandvoort (confirmed pairwise: every one of them is within ~8km of
// its own nearest neighbor in that cluster), so a business genuinely located
// elsewhere still always got matched to whichever one happened to be
// least-far, no matter how far that actually was — `resolveNearestCity` had
// no distance cap at all. Confirmed live, the exact real case behind this
// report: "Café de Boom" in Katwijk aan Zee (52.2039, 4.3959) is a real
// 19.7km from Zandvoort, its "nearest" active city — clearly a different
// town, not a boundary rounding case, yet it was silently assigned Zandvoort
// as `city_id`. Capped at 10km — comfortably above the real cluster's own
// ~8km max internal spacing (so a genuine in-cluster match is never
// rejected), comfortably below this real 19.7km miss. Fixed at the source
// (used by both self-registration and this profile-edit's own auto-resolve)
// rather than only in the display layer, since a wrong `city_id` silently
// written to `locations` is a real data-integrity problem beyond just what
// one label shows — it also feeds Give's own eligibility/nearest-city logic.
const MAX_CITY_MATCH_KM = 10;

/**
 * @param {number|null} lat
 * @param {number|null} lng
 * @returns {Promise<string|null>} the nearest active city's id, or null if
 *   no coordinates were given, no active city has coordinates on file, or
 *   the nearest one is further than MAX_CITY_MATCH_KM away (no real match).
 */
export async function resolveNearestCityId(lat, lng) {
  const nearest = await resolveNearestCity(lat, lng);
  return nearest?.id ?? null;
}

/**
 * Onboarding Journey UX Refresh (2026-09-17) — direct user request: the
 * Business-details step's own "City" field should fill in immediately once
 * a point is picked on the map, not only after a Save round-trip. The
 * naive fix (show whatever Nominatim's own reverse-geocode call already
 * resolves the city TO, `geocode.service.js:reverseGeocode`) is real but
 * WRONG here — this app's actual saved `city_id` is resolved by NEAREST
 * ACTIVE `cities` ROW (this exact function, distance-based, only 8 real
 * candidates), not by whatever free-text place name Nominatim's own
 * (much larger, unrelated) database happens to call the area — those two
 * can genuinely disagree at a boundary. Exposed as its own function (not
 * just inlined into the id-only lookup above) so the new public endpoint
 * can show the SAME city the eventual Save will actually persist, not a
 * second, possibly-different guess.
 *
 * @param {number|null} lat
 * @param {number|null} lng
 * @returns {Promise<{id: string, name: string}|null>} null when no
 *   coordinates were given, no active city has coordinates on file, or the
 *   nearest one is further than MAX_CITY_MATCH_KM (no real fallback guess).
 */
// Migration 252: every place in the Netherlands (more than PostgREST's 1000-row page), any region, so a business outside the active
// region still gets its real place (selectable once Admin switches that region on). Kept for a minute: the list rarely changes.
let placesCache = null;
async function activePlaces() {
  if (placesCache && Date.now() - placesCache.at < 60_000) return placesCache.rows;
  const rows = await fetchAllRows(() => supabaseAdmin.from('cities').select('id, name, coordinates').eq('is_active', true));
  placesCache = { at: Date.now(), rows };
  return rows;
}

export async function resolveNearestCity(lat, lng) {
  if (lat == null || lng == null) return null;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return null;

  const cities = await activePlaces();

  let best = null;
  let bestKm = Infinity;
  for (const city of cities ?? []) {
    if (city.coordinates?.lat == null || city.coordinates?.lng == null) continue;
    const km = haversineKm(latNum, lngNum, city.coordinates.lat, city.coordinates.lng);
    if (km < bestKm) {
      bestKm = km;
      best = { id: city.id, name: city.name };
    }
  }
  if (bestKm > MAX_CITY_MATCH_KM) return null;
  return best;
}
