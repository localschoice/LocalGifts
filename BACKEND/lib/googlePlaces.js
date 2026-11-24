/**
 * Google Places API (New), server side only (the key never reaches a browser). Used for:
 *   - address autocomplete (Places Autocomplete + Place Details, billed per session via a session token)
 *   - the Store Page Google rating (rating + review count + Maps link of a linked Google listing)
 * Without GOOGLE_MAPS_API_KEY every function reports "not configured" and callers fall back (Nominatim search, LocalGifts reviews).
 */
const BASE = 'https://places.googleapis.com/v1';
const TIMEOUT_MS = 4000;

export const googlePlacesEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

async function call(path, { method = 'GET', body, fieldMask, query = '' }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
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

/** Test hook. */
export function _clearRatingCache() { ratingCache.clear(); profileCache.clear(); }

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
