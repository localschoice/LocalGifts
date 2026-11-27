/**
 * Google Places API (New), server side only (the key never reaches a browser). Used for:
 *   - address autocomplete (Places Autocomplete + Place Details, billed per session via a session token)
 *   - the Store Page Google rating (rating + review count + Maps link of a linked Google listing)
 * Without GOOGLE_MAPS_API_KEY every function reports "not configured" and callers fall back (Nominatim search, LocalGifts reviews).
 */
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
export async function autocomplete(input, { sessionToken, language = 'nl' } = {}) {
  const data = await call('/places:autocomplete', {
    method: 'POST',
    body: { input, includedRegionCodes: ['nl'], languageCode: language, sessionToken: cleanSession(sessionToken) },
  });
  return (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .slice(0, 5)
    .map((p) => ({ label: p.text?.text ?? '', place_id: p.placeId, lat: null, lng: null, provider: 'google' }));
}

/**
 * Coordinates + address of one suggestion (ends the autocomplete session).
 * @returns {Promise<{ place_id, label, lat, lng, name, postcode, is_business }>}
 */
export async function placeLocation(placeId, { sessionToken, language = 'nl' } = {}) {
  const tok = cleanSession(sessionToken);
  const data = await call(`/places/${encodeURIComponent(placeId)}`, {
    fieldMask: 'id,formattedAddress,location,displayName,types,addressComponents',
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

const normalizeName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Same business name? One name contains the other, or most of our name's words appear in Google's. */
export function namesMatch(ours, theirs) {
  const a = normalizeName(ours); const b = normalizeName(theirs);
  if (!a || !b) return false;
  if (a.replace(/ /g, '').length >= 4 && (b.replace(/ /g, '').includes(a.replace(/ /g, '')) || a.replace(/ /g, '').includes(b.replace(/ /g, '')))) return true;
  const words = a.split(' ').filter((w) => w.length >= 3);
  if (!words.length) return false;
  const theirsWords = new Set(b.split(' '));
  return words.filter((w) => theirsWords.has(w)).length / words.length >= 0.6;
}

const metersBetween = (a, b) => {
  const R = 6371000; const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const MATCH_RADIUS_M = 250;

/**
 * A location without an Admin-linked listing: ONE Text Search (IDs only, Google's free SKU) by name + address near its coordinates.
 * The result is accepted only when Google's name matches ours AND it lies within 250 m of the saved coordinates (or, without
 * coordinates, its address contains our postcode). Kept in memory for a day, a miss too; nothing is written to the database
 * (a permanent link stays an Admin action).
 * @returns {Promise<string|null>} the Place ID, or null
 */
const resolveCache = new Map();
const RESOLVE_TTL_MS = 24 * 60 * 60 * 1000;
export const autoLinkEnabled = () => googlePlacesEnabled() && !/^(0|off|false|no)$/i.test(process.env.GOOGLE_PLACES_AUTO_LINK ?? '');

export async function resolvePlaceForLocation({ id, name, address, city, lat, lng, postcode, language = 'nl' } = {}) {
  if (!id || !name || !autoLinkEnabled()) return null;
  const hit = resolveCache.get(id);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.value;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const pc = String(postcode ?? (String(address ?? '').match(/\b\d{4}\s?[A-Z]{2}\b/i)?.[0] ?? '')).replace(/\s/g, '').toUpperCase();
  let value = null;
  try {
    if (hasCoords || pc) {
      const data = await call('/places:searchText', {
        method: 'POST',
        fieldMask: 'places.id',
        timeoutMs: STORE_TIMEOUT_MS,
        body: {
          textQuery: [name, address, city].filter(Boolean).join(', '),
          regionCode: 'nl',
          pageSize: 1,
          ...(hasCoords ? { locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 500 } } } : {}),
        },
      });
      const candidate = data.places?.[0]?.id ?? null;
      if (candidate) {
        const details = await placeStorePage(candidate, { language }); // the same call the page makes next, so it is served from memory
        const near = hasCoords && details?.location ? metersBetween({ lat, lng }, details.location) <= MATCH_RADIUS_M : false;
        const samePostcode = !hasCoords && pc && String(details?.address ?? '').replace(/\s/g, '').toUpperCase().includes(pc);
        if (details && namesMatch(name, details.name) && (near || samePostcode)) value = candidate;
      }
    }
  } catch (e) {
    console.error('[googlePlaces] place resolve failed:', e.message);
  }
  resolveCache.set(id, { at: Date.now(), value });
  return value;
}

/** Test hook. */
export function _clearRatingCache() { ratingCache.clear(); profileCache.clear(); storeCache.clear(); resolveCache.clear(); }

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
