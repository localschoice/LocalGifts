/**
 * Client 27 Nov 2026, Store Page items 3 + 4: Google opening hours (current > regular > LocalGifts), the cached Store Page lookup,
 * the cautious automatic place match, and "Schrijf een review" access. Google is never called: global fetch is replaced.
 * Run: node --test --experimental-test-module-mocks __tests__/storeHoursReviews27nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const calls = [];
let reply = () => ({ ok: true, body: {} });
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts });
  const r = await reply(String(url), opts);
  if (r.throws) throw new Error(r.throws);
  return { ok: r.ok, status: r.ok ? 200 : 500, json: async () => r.body };
};

const { normalizeGoogleHours } = await import('../lib/googleHours.js');
const gp = await import('../lib/googlePlaces.js');
const { getLocationReviewAccess } = await import('../services/lg.review.service.js');

const at = (y, m, d) => ({ year: y, month: m, day: d });
// 2026-11-27 is a Friday (Google day 5)
const TODAY = '2026-11-27';

test('current hours: seven dated days, special day flagged, a day without periods = Closed', () => {
  const place = {
    currentOpeningHours: {
      periods: [
        { open: { day: 5, hour: 9, minute: 0, date: at(2026, 11, 27) }, close: { day: 5, hour: 17, minute: 30, date: at(2026, 11, 27) } },
        { open: { day: 6, hour: 10, minute: 0, date: at(2026, 11, 28) }, close: { day: 6, hour: 14, minute: 0, date: at(2026, 11, 28) } },
        // Monday a lunch and an overnight evening period
        { open: { day: 1, hour: 11, minute: 0, date: at(2026, 11, 30) }, close: { day: 1, hour: 14, minute: 0, date: at(2026, 11, 30) } },
        { open: { day: 1, hour: 18, minute: 0, date: at(2026, 11, 30) }, close: { day: 2, hour: 1, minute: 0, date: at(2026, 12, 1) } },
      ],
      specialDays: [{ date: at(2026, 11, 28) }],
    },
    regularOpeningHours: { periods: [{ open: { day: 6, hour: 9, minute: 0 }, close: { day: 6, hour: 17, minute: 0 } }] },
  };
  const h = normalizeGoogleHours(place, TODAY);
  assert.equal(h.source, 'google_current');
  assert.deepEqual(h.days.map((d) => d.date), ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(h.days[0].periods, [{ open: '09:00', close: '17:30' }]);
  assert.deepEqual(h.days[1], { date: '2026-11-28', periods: [{ open: '10:00', close: '14:00' }], special: true });
  assert.deepEqual(h.days[2].periods, [], 'Sunday closed by Google');
  assert.deepEqual(h.days[3].periods, [{ open: '11:00', close: '14:00' }, { open: '18:00', close: '01:00' }]);
  assert.deepEqual(h.weekly.saturday, [{ open: '09:00', close: '17:00' }], 'weekly = the regular hours');
});

test('regular hours when current hours are missing; 24/7; closed listing; nothing -> null', () => {
  const reg = normalizeGoogleHours({ regularOpeningHours: { periods: [{ open: { day: 0, hour: 12, minute: 0 }, close: { day: 0, hour: 16, minute: 0 } }] } }, TODAY);
  assert.equal(reg.source, 'google_regular');
  assert.equal(reg.days, null);
  assert.deepEqual(reg.weekly.sunday, [{ open: '12:00', close: '16:00' }]);
  assert.deepEqual(reg.weekly.monday, []);

  const allDay = normalizeGoogleHours({ currentOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } }, TODAY);
  assert.ok(allDay.days.every((d) => d.periods[0].open === '00:00' && d.periods[0].close === '23:59'));

  const closed = normalizeGoogleHours({ businessStatus: 'CLOSED_TEMPORARILY', regularOpeningHours: { periods: [{ open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 17, minute: 0 } }] } }, TODAY);
  assert.equal(closed.source, 'google_closed');
  assert.ok(closed.days.every((d) => d.periods.length === 0));

  assert.equal(normalizeGoogleHours({ currentOpeningHours: { periods: [] }, regularOpeningHours: {} }, TODAY), null);
  assert.equal(normalizeGoogleHours(null, TODAY), null);
});

test('placeStorePage: one call (rating, reviews, hours), key in header only, cached; a failure is cached briefly and returns null', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  gp._clearRatingCache();
  calls.length = 0;
  reply = () => ({ ok: true, body: { id: 'ChIJstore1', rating: 4.4, userRatingCount: 12, displayName: { text: 'Bistro' }, reviews: [{ rating: 5, text: { text: 'Top' }, authorAttribution: { displayName: 'An' }, relativePublishTimeDescription: '2 weken geleden' }], regularOpeningHours: { periods: [] } } });
  const a = await gp.placeStorePage('ChIJstore1', { language: 'nl' });
  const b = await gp.placeStorePage('ChIJstore1', { language: 'nl' });
  assert.equal(calls.length, 1, 'second view from memory');
  assert.equal(a, b);
  assert.equal(a.profile.rating, 4.4);
  assert.equal(a.profile.reviews[0].author, 'An');
  assert.match(calls[0].opts.headers['X-Goog-FieldMask'], /currentOpeningHours/);
  assert.match(calls[0].opts.headers['X-Goog-FieldMask'], /regularOpeningHours/);
  assert.ok(!calls[0].url.includes('test-key'));

  calls.length = 0;
  reply = () => ({ throws: 'aborted' });
  assert.equal(await gp.placeStorePage('ChIJstore2'), null);
  assert.equal(await gp.placeStorePage('ChIJstore2'), null);
  assert.equal(calls.length, 1, 'failure not retried on every view');
});

test('resolvePlaceForLocation: accepted only for the same name nearby; IDs-only search; misses cached; can be switched off', async () => {
  gp._clearRatingCache();
  calls.length = 0;
  const details = { id: 'ChIJauto1', displayName: { text: 'Bistro de Haven' }, location: { latitude: 52.3801, longitude: 4.6301 }, formattedAddress: 'Spaarne 1, 2011 AA Haarlem' };
  reply = (url) => (url.includes(':searchText') ? { ok: true, body: { places: [{ id: 'ChIJauto1' }] } } : { ok: true, body: details });
  const id = await gp.resolvePlaceForLocation({ id: 'loc-a', name: 'Bistro De Haven', address: 'Spaarne 1', city: 'Haarlem', lat: 52.38, lng: 4.63 });
  assert.equal(id, 'ChIJauto1');
  const search = calls.find((c) => c.url.includes(':searchText'));
  assert.equal(search.opts.headers['X-Goog-FieldMask'], 'places.id', 'free IDs-only search');
  assert.equal(JSON.parse(search.opts.body).regionCode, 'nl');

  // another business at that address
  reply = (url) => (url.includes(':searchText') ? { ok: true, body: { places: [{ id: 'ChIJother' }] } } : { ok: true, body: { ...details, id: 'ChIJother', displayName: { text: 'Kapsalon Knip' } } });
  assert.equal(await gp.resolvePlaceForLocation({ id: 'loc-b', name: 'Bistro De Haven', lat: 52.38, lng: 4.63 }), null);
  // same name, but 2 km away
  reply = (url) => (url.includes(':searchText') ? { ok: true, body: { places: [{ id: 'ChIJfar' }] } } : { ok: true, body: { ...details, id: 'ChIJfar', location: { latitude: 52.398, longitude: 4.63 } } });
  assert.equal(await gp.resolvePlaceForLocation({ id: 'loc-c', name: 'Bistro De Haven', lat: 52.38, lng: 4.63 }), null);
  calls.length = 0;
  assert.equal(await gp.resolvePlaceForLocation({ id: 'loc-c', name: 'Bistro De Haven', lat: 52.38, lng: 4.63 }), null);
  assert.equal(calls.length, 0, 'a miss is remembered');
  // no coordinates and no postcode: no search at all
  assert.equal(await gp.resolvePlaceForLocation({ id: 'loc-d', name: 'Bistro', address: 'Test Street 1' }), null);
  assert.equal(calls.length, 0);

  process.env.GOOGLE_PLACES_AUTO_LINK = 'off';
  assert.equal(await gp.resolvePlaceForLocation({ id: 'loc-e', name: 'Bistro De Haven', lat: 52.38, lng: 4.63 }), null);
  assert.equal(calls.length, 0);
  delete process.env.GOOGLE_PLACES_AUTO_LINK;
});

test('namesMatch', () => {
  assert.ok(gp.namesMatch('Café de Zwaan', 'Cafe De Zwaan Haarlem'));
  assert.ok(gp.namesMatch('Soulfood Originals', 'Soulfood Originals'));
  assert.ok(!gp.namesMatch('Bistro', 'Kapsalon Knip'));
  assert.ok(!gp.namesMatch('', 'x'));
});

// ── "Schrijf een review" access ───────────────────────────────────────────────
const LOC = 'loc-rev';
const ME = 'cust-1';
beforeEach(() => db.reset());
const inst = (id, extra) => ({ id, location_id: LOC, status: 'redeemed', refund_lock: null, is_gift: true, buyer_profile_id: 'someone', recipient_profile_id: ME, ...extra });

test('review access: signed out / no used Gift / open review / created for a partly used Gift / reviewed', async () => {
  assert.deepEqual(await getLocationReviewAccess(LOC, null), { state: 'sign_in' });

  db.seed('gift_instances', [inst('i-active', { status: 'active' }), inst('i-other', { recipient_profile_id: 'other' }), inst('i-buyer', { buyer_profile_id: ME, recipient_profile_id: 'friend' })]);
  assert.deepEqual(await getLocationReviewAccess(LOC, ME), { state: 'no_used_gift' }, 'unused, someone else’s, or given away');

  db.seed('gift_instances', [inst('i-full')]);
  db.seed('gift_reviews', [{ id: 'r1', gift_instance_id: 'i-full', location_id: LOC, review_token: 'tok-full', submitted_at: null }]);
  assert.deepEqual(await getLocationReviewAccess(LOC, ME), { state: 'can_review', review_token: 'tok-full' });

  db.rows('gift_reviews')[0].submitted_at = new Date().toISOString();
  assert.deepEqual(await getLocationReviewAccess(LOC, ME), { state: 'reviewed' });

  // a partly used Value Gift (self purchase) has no review row yet: one is created, no email involved
  db.seed('gift_instances', [inst('i-part', { status: 'partially_redeemed', is_gift: false, buyer_profile_id: ME, recipient_profile_id: null })]);
  const r = await getLocationReviewAccess(LOC, ME);
  assert.equal(r.state, 'can_review');
  const row = db.rows('gift_reviews').find((x) => x.gift_instance_id === 'i-part');
  assert.equal(row.review_token, r.review_token);
  assert.equal(row.location_id, LOC);
  assert.equal(row.invite_sent_at ?? null, null);
  const again = await getLocationReviewAccess(LOC, ME);
  assert.equal(again.review_token, r.review_token, 'no second row');
  assert.equal(db.rows('gift_reviews').length, 2);

  // a refunded-locked Gift does not count
  db.reset();
  db.seed('gift_instances', [inst('i-lock', { refund_lock: 'chargeback' })]);
  assert.deepEqual(await getLocationReviewAccess(LOC, ME), { state: 'no_used_gift' });
});
