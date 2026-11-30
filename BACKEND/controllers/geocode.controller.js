import { searchAddress, reverseGeocode } from '../services/geocode.service.js';
import { googleReverseGeocode } from '../lib/googlePlaces.js';
import { resolveNearestCity } from '../services/cityResolver.service.js';
import { googlePlacesEnabled, autocomplete, placeLocation } from '../lib/googlePlaces.js';

// GET /api/geocode/search?q=... — public, no auth (needed pre-signup).
export async function search(req, res) {
  try {
    const q = (req.query.q || '').trim();
    if (!q || q.length < 3) return res.status(200).json([]);
    // Google Places autocomplete when the key is configured (suggestions carry `place_id`; coordinates come from GET /place/:id);
    // otherwise, or if Google fails, the existing Nominatim search (results carry lat/lng directly).
    if (googlePlacesEnabled()) {
      try {
        const lang = req.query.lang === 'en' ? 'en' : 'nl';
        return res.status(200).json(await autocomplete(q, { sessionToken: req.query.session, language: lang, businessesOnly: req.query.kind === 'business' }));
      } catch (err) {
        console.error('[geocode.controller] google autocomplete failed, using Nominatim:', err.message);
      }
    }
    const results = await searchAddress(q);
    return res.status(200).json(results);
  } catch (err) {
    console.error('[geocode.controller] search error:', err.message);
    return res.status(502).json({ status: 'error', error: 'geocode_unavailable' });
  }
}

// GET /api/geocode/reverse?lat=..&lng=.. — public, no auth.
export async function reverse(req, res) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ status: 'error', error: 'lat and lng are required' });
    }
    // Google first (19 Nov 2026: Google Maps everywhere); the free Nominatim lookup stays as the fallback.
    let result = null;
    try { result = await googleReverseGeocode(lat, lng, { language: req.query.lang }); } catch (e) { console.error('[geocode] google reverse failed, falling back:', e.message); }
    if (!result) result = await reverseGeocode(lat, lng);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[geocode.controller] reverse error:', err.message);
    return res.status(502).json({ status: 'error', error: 'geocode_unavailable' });
  }
}

// GET /api/geocode/nearest-city?lat=..&lng=.. — public, no auth. Direct
// user request: the Business-details map picker's own "City" field should
// fill in immediately, showing the SAME city `business.profile.service.js`
// will actually resolve and save (nearest active `cities` row by
// coordinates) — not Nominatim's own, possibly-different place name (see
// `cityResolver.service.js:resolveNearestCity`'s own doc comment for why
// those can genuinely disagree).
export async function nearestCity(req, res) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ status: 'error', error: 'lat and lng are required' });
    }
    const city = await resolveNearestCity(lat, lng);
    return res.status(200).json(city);
  } catch (err) {
    console.error('[geocode.controller] nearestCity error:', err.message);
    return res.status(502).json({ status: 'error', error: 'city_lookup_unavailable' });
  }
}

// GET /api/geocode/place/:placeId?session=... - coordinates + address of one Google suggestion (public, needed pre-signup).
export async function place(req, res) {
  try {
    if (!googlePlacesEnabled()) return res.status(404).json({ status: 'error', error: 'google_not_configured' });
    const id = String(req.params.placeId || '');
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) return res.status(400).json({ status: 'error', error: 'invalid_place_id' });
    const lang = req.query.lang === 'en' ? 'en' : 'nl';
    return res.status(200).json(await placeLocation(id, { sessionToken: req.query.session, language: lang }));
  } catch (err) {
    console.error('[geocode.controller] place error:', err.message);
    return res.status(502).json({ status: 'error', error: 'geocode_unavailable' });
  }
}
