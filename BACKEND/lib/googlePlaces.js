/**
 * Google Places API (New), server side only (the key never reaches a browser). Used for:
 *   - address autocomplete (Places Autocomplete + Place Details, billed per session via a session token)
 *   - the Store Page Google rating (rating + review count + Maps link of a linked Google listing)
 * Without GOOGLE_MAPS_API_KEY every function reports "not configured" and callers fall back (Nominatim search, LocalGifts reviews).
 */
import { scoreGoogleMatch } from './googlePlaceMatch.js';

const BASE = 'https://places.googleapis.com/v1';
const TIMEOUT_MS = 4000;

export const googlePlacesEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

async function call(path, { method = 'GET', body, fieldMask, query = '', timeoutMs = TIMEOUT_MS }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}${query}`, {
      method,
      signal: ctl.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': process.env.GOOGLE_MAPS_API_KEY,
        ...(fieldMask ? { 'X-Goog-FieldMask': fieldMask } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Google Places ${res.status}: ${data?.error?.status ?? ''}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

const cleanSession = (s) => (typeof s === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(s) ? s : undefined);

/**
 * Suggestions for a typed address or business name in the Netherlands.
 * @returns {Promise<{ label: string, place_id: string, lat: null, lng: null, provider: 'google' }[]>}
 */
export async function autocomplete(input, { sessionToken, language = 'nl', businessesOnly = false } = {}) {
  const base = { input, includedRegionCodes: ['nl'], languageCode: language, sessionToken: cleanSession(sessionToken) };
  let data;
  if (businessesOnly) {
    // "Suggest a Local Favourite" searches businesses only (no plain street addresses). Should Google refuse the type filter, the
    // plain search below still answers (a business name finds the business either way).
    try {
      data = await call('/places:autocomplete', { method: 'POST', body: { ...base, includedPrimaryTypes: ['establishment'] } });
    } catch (err) {
      console.error('[googlePlaces] business-only autocomplete failed, retrying without the type filter:', err.message);
    }
  }
  if (!data) data = await call('/places:autocomplete', { method: 'POST', body: base });
  return (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .slice(0, 5)
    .map((p) => ({ label: p.text?.text ?? '', place_id: p.placeId, lat: null, lng: null, provider: 'google' }));
}

/**
 * Coordinates + address of one suggestion (ends the autocomplete session).
 * @returns {Promise<{ place_id, label, lat, lng, name, postcode, city, category, is_business }>}
 */
export async function placeLocation(placeId, { sessionToken, language = 'nl' } = {}) {
  const tok = cleanSession(sessionToken);
  const data = await call(`/places/${encodeURIComponent(placeId)}`, {
    fieldMask: 'id,formattedAddress,location,displayName,types,addressComponents,primaryTypeDisplayName',
    query: `?languageCode=${language}${tok ? `&sessionToken=${tok}` : ''}`,
  });
  const comp = (type) => (data.addressComponents ?? []).find((c) => (c.types ?? []).includes(type))?.longText ?? null;
  const types = data.types ?? [];
  return {
    place_id: data.id,
    label: (data.formattedAddress ?? '').replace(/, Nederland$|, Netherlands$/, ''),
    lat: data.location?.latitude ?? null,
    lng: data.location?.longitude ?? null,
    name: data.displayName?.text ?? null,
    postcode: comp('postal_code'),
    city: comp('locality') ?? comp('postal_town') ?? null,
    category: data.primaryTypeDisplayName?.text ?? null,
    is_business: types.includes('establishment') || types.includes('point_of_interest'),
  };
}

// Rating of a linked listing: briefly kept in memory so a busy Store Page does not call Google on every view.
const ratingCache = new Map();
const RATING_TTL_MS = 6 * 60 * 60 * 1000;

/** @returns {Promise<{ rating: number, count: number, url: string|null, name: string|null }|null>} */
export async function placeRating(placeId) {
  if (!placeId || !googlePlacesEnabled()) return null;
  const hit = ratingCache.get(placeId);
  if (hit && Date.now() - hit.at < RATING_TTL_MS) return hit.value;
  const data = await call(`/places/${encodeURIComponent(placeId)}`, { fieldMask: 'id,rating,userRatingCount,googleMapsUri,displayName' });
  const value = typeof data.rating === 'number' && data.userRatingCount > 0
    ? { rating: data.rating, count: data.userRatingCount, url: data.googleMapsUri ?? null, name: data.displayName?.text ?? null }
    : null;
  ratingCache.set(placeId, { at: Date.now(), value });
  return value;
}

// Store Page Google profile: rating + up to 5 reviews (Google's own maximum) in the visitor's language. Cached per place + language.
const profileCache = new Map();

const mapReview = (r) => ({
  author: r.authorAttribution?.displayName ?? null,
  author_url: r.authorAttribution?.uri ?? null,
  author_photo: r.authorAttribution?.photoUri ?? null,
  rating: typeof r.rating === 'number' ? r.rating : null,
  text: r.text?.text ?? r.originalText?.text ?? '',
  language: r.text?.languageCode ?? r.originalText?.languageCode ?? null,
  relative_time: r.relativePublishTimeDescription ?? null,
  published_at: r.publishTime ?? null,
  google_maps_uri: r.googleMapsUri ?? null,
});

/**
 * @returns {Promise<{ rating, count, url, name, reviews: object[] }|null>} null when nothing to show (no key, no place, no ratings)
 */
export async function placeProfile(placeId, { language = 'nl' } = {}) {
  if (!placeId || !googlePlacesEnabled()) return null;
  const lang = language === 'en' ? 'en' : 'nl';
  const key = `${placeId}|${lang}`;
  const hit = profileCache.get(key);
  if (hit && Date.now() - hit.at < RATING_TTL_MS) return hit.value;
  const data = await call(`/places/${encodeURIComponent(placeId)}`, {
    fieldMask: 'id,rating,userRatingCount,googleMapsUri,displayName,reviews',
    query: `?languageCode=${lang}`,
  });
  const reviews = (data.reviews ?? []).map(mapReview).filter((r) => r.rating != null).slice(0, 5);
  const value = typeof data.rating === 'number' && data.userRatingCount > 0
    ? { rating: data.rating, count: data.userRatingCount, url: data.googleMapsUri ?? null, name: data.displayName?.text ?? null, reviews }
    : null;
  profileCache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Store Page (client 27 Nov 2026, items 3 + 4): ONE Place Details call for the rating, up to 5 reviews and the opening hours
 * (current + regular) of a listing. Google's terms allow storing only the Place ID, so the answer is kept in memory for a few hours,
 * a failed lookup for a few minutes (the page then falls back without waiting on Google again). Never throws.
 * @returns {Promise<{ profile: object|null, raw_hours: object|null, name: string|null, location: {lat,lng}|null, address: string|null }|null>}
 */
const storeCache = new Map();
const STORE_TTL_MS = 3 * 60 * 60 * 1000;
const STORE_FAIL_TTL_MS = 10 * 60 * 1000;
const STORE_TIMEOUT_MS = 3000;
const STORE_FIELDS = 'id,rating,userRatingCount,googleMapsUri,displayName,reviews,currentOpeningHours,regularOpeningHours,businessStatus,location,formattedAddress';

export async function placeStorePage(placeId, { language = 'nl' } = {}) {
  if (!placeId || !googlePlacesEnabled()) return null;
  const lang = language === 'en' ? 'en' : 'nl';
  const key = `${placeId}|${lang}`;
  const hit = storeCache.get(key);
  if (hit && Date.now() - hit.at < (hit.value ? STORE_TTL_MS : STORE_FAIL_TTL_MS)) return hit.value;
  let value = null;
  try {
    const data = await call(`/places/${encodeURIComponent(placeId)}`, { fieldMask: STORE_FIELDS, query: `?languageCode=${lang}`, timeoutMs: STORE_TIMEOUT_MS });
    const reviews = (data.reviews ?? []).map(mapReview).filter((r) => r.rating != null).slice(0, 5);
    value = {
      profile: typeof data.rating === 'number' && data.userRatingCount > 0
        ? { rating: data.rating, count: data.userRatingCount, url: data.googleMapsUri ?? null, name: data.displayName?.text ?? null, reviews }
        : null,
      raw_hours: { businessStatus: data.businessStatus ?? null, currentOpeningHours: data.currentOpeningHours ?? null, regularOpeningHours: data.regularOpeningHours ?? null },
      name: data.displayName?.text ?? null,
      location: data.location ? { lat: data.location.latitude, lng: data.location.longitude } : null,
      address: data.formattedAddress ?? null,
      url: data.googleMapsUri ?? null,
    };
  } catch (e) {
    console.error('[googlePlaces] store page lookup failed:', e.message);
  }
  storeCache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Name + address of a listing for the Admin link views (owner decision 30 Nov 2026: Google's name / address are never stored in the
 * database, only shown live). Served from the Store Page lookup when that is in memory, else ONE cheap details call (id, name, address).
 * Kept in memory for 30 minutes (a miss for 5). Never throws.
 * @returns {Promise<{ name: string|null, address: string|null }|null>}
 */
const summaryCache = new Map();
const SUMMARY_TTL_MS = 30 * 60 * 1000;
const SUMMARY_FAIL_TTL_MS = 5 * 60 * 1000;
export async function placeSummary(placeId) {
  if (!placeId || !googlePlacesEnabled()) return null;
  const store = storeCache.get(`${placeId}|nl`) ?? storeCache.get(`${placeId}|en`);
  if (store?.value && Date.now() - store.at < STORE_TTL_MS) return { name: store.value.name, address: store.value.address };
  const hit = summaryCache.get(placeId);
  if (hit && Date.now() - hit.at < (hit.value ? SUMMARY_TTL_MS : SUMMARY_FAIL_TTL_MS)) return hit.value;
  let value = null;
  try {
    const data = await call(`/places/${encodeURIComponent(placeId)}`, { fieldMask: 'id,displayName,formattedAddress', query: '?languageCode=nl', timeoutMs: STORE_TIMEOUT_MS });
    value = { name: data.displayName?.text ?? null, address: data.formattedAddress ?? null };
  } catch (e) {
    console.error('[googlePlaces] place summary failed:', e.message);
  }
  summaryCache.set(placeId, { at: Date.now(), value });
  return value;
}

// Matching rules live in lib/googlePlaceMatch.js (client answer 4, 30 Nov 2026): name AND address / distance, otherwise no link.
export { namesMatch, scoreGoogleMatch } from './googlePlaceMatch.js';

export const autoLinkEnabled = () => googlePlacesEnabled() && !/^(0|off|false|no)$/i.test(process.env.GOOGLE_PLACES_AUTO_LINK ?? '');

/**
 * Candidate listings for a location without a link: ONE Text Search (IDs only, Google's free SKU) by name + address near its coordinates.
 * Up to 3 Place IDs, best first. Kept in memory for a day (a miss too). Needs coordinates or a postcode; never throws.
 * @returns {Promise<string[]>}
 */
const searchCache = new Map();
const RESOLVE_TTL_MS = 24 * 60 * 60 * 1000;
export async function searchPlaceCandidates({ id, name, address, city, lat, lng, postcode } = {}) {
  if (!id || !name || !autoLinkEnabled()) return [];
  const hit = searchCache.get(id);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.value;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const pc = String(postcode ?? (String(address ?? '').match(/\b\d{4}\s?[A-Z]{2}\b/i)?.[0] ?? '')).replace(/\s/g, '').toUpperCase();
  let value = [];
  if (hasCoords || pc) {
    try {
      const data = await call('/places:searchText', {
        method: 'POST',
        fieldMask: 'places.id',
        timeoutMs: STORE_TIMEOUT_MS,
        body: {
          textQuery: [name, address, city].filter(Boolean).join(', '),
          regionCode: 'nl',
          pageSize: 3,
          ...(hasCoords ? { locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 500 } } } : {}),
        },
      });
      value = (data.places ?? []).map((p) => p.id).filter(Boolean).slice(0, 3);
    } catch (e) {
      console.error('[googlePlaces] place search failed:', e.message);
    }
  }
  searchCache.set(id, { at: Date.now(), value });
  return value;
}

/**
 * Memory-only automatic match (used while migration 253 is not applied; with it, services/googlePlaceLinks.service.js persists links).
 * The first candidate that is not excluded and passes scoreGoogleMatch as a 'match' wins; uncertain = no link.
 * @returns {Promise<string|null>} the Place ID, or null
 */
export async function resolvePlaceForLocation({ id, name, address, city, lat, lng, postcode, language = 'nl', exclude = [] } = {}) {
  const blocked = new Set(exclude);
  const candidates = (await searchPlaceCandidates({ id, name, address, city, lat, lng, postcode })).filter((c) => !blocked.has(c)).slice(0, 2);
  for (const candidate of candidates) {
    const details = await placeStorePage(candidate, { language }); // the same call the page makes next, so it is served from memory
    if (scoreGoogleMatch({ name, address, postcode, lat, lng }, details).decision === 'match') return candidate;
  }
  return null;
}

/** Test hook. */
export function _clearRatingCache() { ratingCache.clear(); profileCache.clear(); storeCache.clear(); searchCache.clear(); summaryCache.clear(); }

/**
 * Google reverse geocoding (Geocoding API, server key): the address at a point, as "Street 12, 1234 AB City" (", Nederland" removed).
 * @returns {Promise<{ label: string, lat: number, lng: number }|null>} null when Google has no address there
 */
export async function googleReverseGeocode(lat, lng, { language = 'nl' } = {}) {
  if (!googlePlacesEnabled()) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${Number(lat)},${Number(lng)}&language=${language === 'en' ? 'en' : 'nl'}&result_type=street_address|premise|route&key=${encodeURIComponent(process.env.GOOGLE_MAPS_API_KEY)}`;
    const res = await fetch(url, { signal: ctl.signal });
    const data = await res.json().catch(() => ({}));
    if (data.status === 'ZERO_RESULTS') return null;
    if (!res.ok || data.status !== 'OK') throw new Error(`Google geocode ${res.status}: ${data.status ?? ''}`);
    const label = (data.results?.[0]?.formatted_address ?? '').replace(/, (Nederland|Netherlands)$/, '');
    return label ? { label, lat: Number(lat), lng: Number(lng) } : null;
  } finally {
    clearTimeout(timer);
  }
}
