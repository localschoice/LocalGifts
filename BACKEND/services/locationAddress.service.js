/**
 * Admin "correct address" (client report 14 Dec 2026): saving a corrected location used to store only the map point, so the address text,
 * postcode and city kept their old values on the Store Page, Gift page, Give and in the business app. This builds every address field from
 * the saved point, so one save updates all of them together:
 *   address   "Johan Cruijff Boulevard 612, 1101 DS Amsterdam" (the point's own street address; the typed search text when the lookup fails)
 *   postcode  "1101 DS" (from the lookup, else read from the address text, else null)
 *   city_id   the nearest active platform city (same rule as business registration, cityResolver.service.js)
 */
import { reverseGeocodeDetails, postcodeFromText } from './geocode.service.js';
import { resolveNearestCityId } from './cityResolver.service.js';

/**
 * @param {number} lat
 * @param {number} lng
 * @param {string|null} typedLabel  the address text the admin picked or typed (fallback only)
 * @param {{ reverse?: Function, nearestCityId?: Function }} [deps]  injectable for tests
 * @returns {Promise<{ address: string|null, postcode: string|null, city_id: string|null }>}
 */
export async function addressFieldsForPoint(lat, lng, typedLabel = null, deps = {}) {
  const reverse = deps.reverse ?? reverseGeocodeDetails;
  const nearestCityId = deps.nearestCityId ?? resolveNearestCityId;
  const typed = String(typedLabel ?? '').trim() || null;

  const [geo, cityId] = await Promise.all([
    reverse(lat, lng).catch(() => null),
    nearestCityId(lat, lng).catch(() => null),
  ]);

  // A lookup that found no street gives just a place name: then the admin's own text is the better address.
  const geoHasStreet = !!geo?.label && geo.label.includes(',');
  const address = geoHasStreet ? geo.label : (typed ?? geo?.label ?? null);
  const postcode = (geoHasStreet && geo.postcode) || postcodeFromText(address) || null;

  return { address, postcode, city_id: cityId };
}
