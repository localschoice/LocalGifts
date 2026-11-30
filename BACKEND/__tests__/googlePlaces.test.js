/**
 * Google Places (address autocomplete + Store Page rating): request shape, mapping, caching and the Nominatim fallback.
 * Google is never called: global fetch is replaced. Run: node --test --experimental-test-module-mocks __tests__/googlePlaces.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => ({}) } });

const calls = [];
let reply = () => ({ ok: true, body: {} });
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts });
  const r = reply(String(url), opts);
  return { ok: r.ok, status: r.ok ? 200 : 500, json: async () => r.body };
};
const gp = await import('../lib/googlePlaces.js');

test('disabled without a key', async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  assert.equal(gp.googlePlacesEnabled(), false);
  assert.equal(await gp.placeRating('ChIJabcdefghij'), null);
});

test('autocomplete: NL only, session token passed, key in header, suggestions mapped without coordinates', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  calls.length = 0;
  reply = () => ({ ok: true, body: { suggestions: [{ placePrediction: { placeId: 'ChIJ1234567890', text: { text: 'Grote Markt 1, Haarlem' } } }, { queryPrediction: {} }] } });
  const r = await gp.autocomplete('Grote Markt', { sessionToken: 'abc-123-def' });
  assert.deepEqual(r, [{ label: 'Grote Markt 1, Haarlem', place_id: 'ChIJ1234567890', lat: null, lng: null, provider: 'google' }]);
  const body = JSON.parse(calls[0].opts.body);
  assert.deepEqual(body.includedRegionCodes, ['nl']);
  assert.equal(body.sessionToken, 'abc-123-def');
  assert.equal(calls[0].opts.headers['X-Goog-Api-Key'], 'test-key');
  assert.ok(!calls[0].url.includes('test-key'), 'key never in the URL');
});

test('placeLocation: coordinates, short label, postcode, business flag', async () => {
  reply = () => ({ ok: true, body: { id: 'ChIJ1234567890', formattedAddress: 'Grote Markt 1, 2011 RD Haarlem, Nederland', location: { latitude: 52.38, longitude: 4.63 }, displayName: { text: 'Bistro' }, types: ['restaurant', 'establishment'], addressComponents: [{ types: ['postal_code'], longText: '2011 RD' }] } });
  const r = await gp.placeLocation('ChIJ1234567890', { sessionToken: 'abc-123-def' });
  assert.deepEqual(r, { place_id: 'ChIJ1234567890', label: 'Grote Markt 1, 2011 RD Haarlem', lat: 52.38, lng: 4.63, name: 'Bistro', postcode: '2011 RD', city: null, category: null, is_business: true });
  assert.ok(calls.at(-1).url.includes('sessionToken=abc-123-def'));
});

test('placeLocation: city + category for Suggest a Local Favourite; autocomplete businessesOnly', async () => {
  reply = () => ({ ok: true, body: { id: 'ChIJbakery0001', formattedAddress: 'Botermarkt 3, 2011 XL Haarlem, Nederland', location: { latitude: 52.38, longitude: 4.63 }, displayName: { text: 'Bakkerij De Hoek' }, primaryTypeDisplayName: { text: 'Bakkerij' }, types: ['bakery', 'establishment'], addressComponents: [{ types: ['locality', 'political'], longText: 'Haarlem' }, { types: ['postal_code'], longText: '2011 XL' }] } });
  const r = await gp.placeLocation('ChIJbakery0001');
  assert.equal(r.city, 'Haarlem');
  assert.equal(r.category, 'Bakkerij');
  assert.equal(r.name, 'Bakkerij De Hoek');
  reply = () => ({ ok: true, body: { suggestions: [] } });
  await gp.autocomplete('Bakkerij', { businessesOnly: true });
  assert.deepEqual(JSON.parse(calls.at(-1).opts.body).includedPrimaryTypes, ['establishment']);
  await gp.autocomplete('Grote Markt');
  assert.equal(JSON.parse(calls.at(-1).opts.body).includedPrimaryTypes, undefined, 'address search unchanged');
  // Google refuses the type filter -> the plain search answers
  let n = 0;
  reply = () => (n++ === 0 ? { ok: false, status: 400, body: { error: { status: 'INVALID_ARGUMENT' } } } : { ok: true, body: { suggestions: [{ placePrediction: { placeId: 'ChIJbakery0001', text: { text: 'Bakkerij De Hoek, Haarlem' } } }] } });
  const r2 = await gp.autocomplete('Bakkerij', { businessesOnly: true });
  assert.equal(r2.length, 1);
  assert.equal(JSON.parse(calls.at(-1).opts.body).includedPrimaryTypes, undefined);
});

test('placeRating: needs real reviews, cached in memory', async () => {
  gp._clearRatingCache();
  calls.length = 0;
  reply = () => ({ ok: true, body: { id: 'ChIJr', rating: 4.6, userRatingCount: 312, googleMapsUri: 'https://maps.google.com/?cid=1', displayName: { text: 'Bistro' } } });
  const a = await gp.placeRating('ChIJrating01');
  const b = await gp.placeRating('ChIJrating01');
  assert.deepEqual(a, { rating: 4.6, count: 312, url: 'https://maps.google.com/?cid=1', name: 'Bistro' });
  assert.deepEqual(b, a);
  assert.equal(calls.length, 1, 'second read from cache');
  reply = () => ({ ok: true, body: { id: 'ChIJn', userRatingCount: 0 } });
  assert.equal(await gp.placeRating('ChIJnoreviews'), null, 'no reviews = no stars');
});

test('search endpoint falls back to Nominatim when Google fails', async () => {
  const { search } = await import('../controllers/geocode.controller.js');
  reply = (url) => (url.includes('places.googleapis.com') ? { ok: false, body: { error: { status: 'PERMISSION_DENIED' } } } : { ok: true, body: [{ display_name: 'Grote Markt, Haarlem', lat: '52.38', lon: '4.63' }] });
  let out; const res = { status() { return this; }, json(b) { out = b; return this; } };
  const errLog = console.error; console.error = () => {};
  await search({ query: { q: 'Grote Markt' } }, res);
  console.error = errLog;
  assert.deepEqual(out, [{ label: 'Grote Markt, Haarlem', lat: 52.38, lng: 4.63 }]);
});

test('placeProfile: rating + at most 5 reviews in the visitor language, cached per language', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  gp._clearRatingCache();
  calls.length = 0;
  const review = (i) => ({ rating: 5 - (i % 2), text: { text: `Heerlijk ${i}`, languageCode: 'nl' }, relativePublishTimeDescription: '2 weken geleden', publishTime: '2026-11-01T10:00:00Z', authorAttribution: { displayName: `Gast ${i}`, uri: `https://maps.google.com/u${i}`, photoUri: 'https://lh3.googleusercontent.com/x' } });
  reply = () => ({ ok: true, body: { id: 'ChIJprofile01', rating: 4.6, userRatingCount: 312, googleMapsUri: 'https://maps.google.com/?cid=1', displayName: { text: 'Bistro' }, reviews: [0, 1, 2, 3, 4, 5].map(review) } });
  const nl = await gp.placeProfile('ChIJprofile01', { language: 'nl' });
  assert.equal(nl.rating, 4.6);
  assert.equal(nl.reviews.length, 5);
  assert.deepEqual(Object.keys(nl.reviews[0]).sort(), ['author', 'author_photo', 'author_url', 'google_maps_uri', 'language', 'published_at', 'rating', 'relative_time', 'text'].sort());
  assert.equal(nl.reviews[0].author, 'Gast 0');
  assert.match(calls[0].url, /languageCode=nl/);
  assert.match(calls[0].opts.headers['X-Goog-FieldMask'], /reviews/);
  await gp.placeProfile('ChIJprofile01', { language: 'nl' });
  assert.equal(calls.length, 1, 'cached');
  await gp.placeProfile('ChIJprofile01', { language: 'en' });
  assert.equal(calls.length, 2, 'other language fetched separately');
  assert.match(calls[1].url, /languageCode=en/);
});

test('placeProfile: no ratings -> null; no key -> null without a call', async () => {
  gp._clearRatingCache();
  calls.length = 0;
  reply = () => ({ ok: true, body: { id: 'ChIJprofile02', userRatingCount: 0, reviews: [] } });
  assert.equal(await gp.placeProfile('ChIJprofile02'), null);
  delete process.env.GOOGLE_MAPS_API_KEY;
  calls.length = 0;
  assert.equal(await gp.placeProfile('ChIJprofile03'), null);
  assert.equal(calls.length, 0);
});

test('googleReverseGeocode: Google address for a point, "Nederland" removed; none -> null; no key -> null', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  calls.length = 0;
  reply = () => ({ ok: true, body: { status: 'OK', results: [{ formatted_address: 'Grote Markt 16, 2011 RD Haarlem, Nederland' }] } });
  const r = await gp.googleReverseGeocode(52.3812, 4.6362);
  assert.deepEqual(r, { label: 'Grote Markt 16, 2011 RD Haarlem', lat: 52.3812, lng: 4.6362 });
  assert.match(calls[0].url, /geocode\/json\?latlng=52\.3812,4\.6362/);
  reply = () => ({ ok: true, body: { status: 'ZERO_RESULTS', results: [] } });
  assert.equal(await gp.googleReverseGeocode(1, 1), null);
  reply = () => ({ ok: true, body: { status: 'REQUEST_DENIED' } });
  await assert.rejects(gp.googleReverseGeocode(1, 1));
  delete process.env.GOOGLE_MAPS_API_KEY;
  assert.equal(await gp.googleReverseGeocode(1, 1), null);
});
