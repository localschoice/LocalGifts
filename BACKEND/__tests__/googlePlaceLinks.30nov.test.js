/**
 * Client answer 4 (30 Nov 2026): Google listing links. Automatic link only when name AND address / distance match; uncertain = no link
 * (pending for Admin); Admin approve / reject / unlink / pick by hand; a rejected connection is never recreated automatically.
 * Google is never called (global fetch replaced), the database is the in-memory harness.
 * Run: node --test --experimental-test-module-mocks __tests__/googlePlaceLinks.30nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const calls = [];
let places = {}; // place id -> Google details body
let searchResult = [];
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts });
  if (String(url).includes(':searchText')) return { ok: true, status: 200, json: async () => ({ places: searchResult.map((id) => ({ id })) }) };
  const id = decodeURIComponent(String(url).split('/places/')[1].split('?')[0]);
  const body = places[id];
  return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404, json: async () => ({ error: { status: 'NOT_FOUND' } }) };
};
process.env.GOOGLE_MAPS_API_KEY = 'test-key';

const gp = await import('../lib/googlePlaces.js');
const { scoreGoogleMatch, namesMatch } = await import('../lib/googlePlaceMatch.js');
const links = await import('../services/googlePlaceLinks.service.js');

const place = (id, name, address, lat, lng) => ({ id, displayName: { text: name }, formattedAddress: address, location: { latitude: lat, longitude: lng }, rating: 4.5, userRatingCount: 10 });
const SOUL = { id: 'loc-soul', partner_id: 'partner-a', name: 'Soulfood Originals', address: 'Snelly, 38, Amsterdamstraat, Haarlem, Noord-Holland, Nederland, 2032 PR, Nederland', coordinates: { lat: 52.3790729, lng: 4.6477946 }, active: true };
const HAVEN = { id: 'loc-haven', partner_id: 'partner-a', name: 'Bistro De Haven', address: 'Spaarne 1, 2011 AA Haarlem', coordinates: { lat: 52.38, lng: 4.63 }, active: true };
const g = (place) => ({ name: place.displayName.text, address: place.formattedAddress, location: { lat: place.location.latitude, lng: place.location.longitude } });

beforeEach(() => {
  db.reset();
  gp._clearRatingCache();
  calls.length = 0;
  searchResult = [];
  places = {
    ChIJsnelly: place('ChIJsnelly', '"Snelly"SUR.IND.AFHAAL', 'Amsterdamstraat 38, 2032 PR Haarlem, Nederland', 52.3790649, 4.6477603),
    ChIJhaven: place('ChIJhaven', 'Bistro de Haven', 'Spaarne 1, 2011 AA Haarlem, Nederland', 52.3801, 4.6301),
    ChIJhaven2: place('ChIJhaven2', 'Bistro De Haven Haarlem', 'Spaarne 1, 2011 AA Haarlem, Nederland', 52.38005, 4.63005),
    ChIJknip0001: place('ChIJknip0001', 'Kapsalon Knip', 'Spaarne 1, 2011 AA Haarlem, Nederland', 52.38, 4.63),
  };
  db.seed('partners', [{ id: 'partner-a', onboarding_status: 'live', active: true }]);
  db.seed('locations', [{ ...SOUL, google_place_id: 'ChIJsnelly' }, { ...HAVEN, google_place_id: null }]);
});

const storeLoc = (row) => ({ id: row.id, partner_id: row.partner_id, name: row.name, address: row.address, lat: row.coordinates.lat, lng: row.coordinates.lng, google_place_id: db.rows('locations').find((l) => l.id === row.id).google_place_id });
const linkRows = (locationId) => db.rows('location_google_links').filter((r) => r.location_id === locationId);
const auditActions = () => db.rows('audit_events').map((r) => r.action);

test('matching rule: name AND address / distance; one of the two = uncertain; contradictions = no link', () => {
  const ours = { name: SOUL.name, address: SOUL.address, lat: SOUL.coordinates.lat, lng: SOUL.coordinates.lng };
  // the known wrong match: another business at the same address
  const soul = scoreGoogleMatch(ours, g(places.ChIJsnelly));
  assert.equal(soul.decision, 'uncertain');
  assert.equal(soul.reason, 'address_only');
  assert.equal(soul.name_match, false);
  assert.equal(soul.address_match, true);

  const haven = { name: HAVEN.name, address: HAVEN.address, lat: 52.38, lng: 4.63 };
  assert.equal(scoreGoogleMatch(haven, g(places.ChIJhaven)).decision, 'match');
  assert.equal(scoreGoogleMatch(haven, g(places.ChIJhaven)).reason, 'name_and_address');
  // the live examples that are right
  assert.equal(scoreGoogleMatch({ name: 'Happy pizza', address: 'Amsterdamstraat 66, 2032 PS Haarlem', lat: 52.3782892, lng: 4.648369 },
    { name: 'Happy Pizza Haarlem', address: 'Amsterdamstraat 66, 2032 PS Haarlem, Nederland', location: { lat: 52.3782892, lng: 4.648369 } }).decision, 'match');
  assert.equal(scoreGoogleMatch({ name: 'Level One', address: 'Corridor 84, 3893 BE Zeewolde', lat: 52.3338812, lng: 5.5194276 },
    { name: 'Next Level Healthclub / Level One Fitclub', address: 'Corridor 84, 3893 BE Zeewolde, Nederland', location: { lat: 52.3338812, lng: 5.5194276 } }).decision, 'match');
  // name only (no address, no coordinates on our side) = uncertain
  assert.equal(scoreGoogleMatch({ name: 'Bistro De Haven' }, g(places.ChIJhaven)).decision, 'uncertain');
  // same name, different postcode next door = uncertain, never linked
  assert.equal(scoreGoogleMatch({ ...haven, address: 'Spaarne 1, 2012 BB Haarlem' }, g(places.ChIJhaven)).reason, 'address_differs');
  // same name, different house number on the same street
  assert.equal(scoreGoogleMatch({ ...haven, address: 'Spaarne 7, Haarlem', lat: NaN, lng: NaN }, g(places.ChIJhaven)).decision, 'uncertain');
  // same name 2 km away
  assert.equal(scoreGoogleMatch({ name: HAVEN.name, lat: 52.398, lng: 4.63 }, g(places.ChIJhaven)).decision, 'no_match');
  // name close by without address evidence: within 100 m is enough
  assert.equal(scoreGoogleMatch({ name: HAVEN.name, lat: 52.38, lng: 4.63 }, g(places.ChIJhaven)).reason, 'name_and_distance');
  // nothing in common
  assert.equal(scoreGoogleMatch({ name: 'Bistro De Haven', address: 'Grote Markt 2, 2011 RD Haarlem' }, g(places.ChIJknip0001)).decision, 'no_match');
});

test('namesMatch: generic words never count, distinctive words must', () => {
  assert.ok(namesMatch('Café de Zwaan', 'Cafe De Zwaan Haarlem'));
  assert.ok(namesMatch('Soulfood Originals', 'Soulfood Originals'));
  assert.ok(!namesMatch('Soulfood Originals', 'Suri SoulFood'));
  assert.ok(!namesMatch('Soulfood Originals', '"Snelly"SUR.IND.AFHAAL'));
  assert.ok(!namesMatch('Bistro', 'Bistro Kapsalon'));
  assert.ok(!namesMatch('Restaurant De Haven', 'Restaurant De Molen'));
  assert.ok(!namesMatch('', 'x'));
});

test('automatic link: a clear match is saved as auto and reused; an uncertain one is pending (not shown)', async () => {
  searchResult = ['ChIJhaven'];
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), 'ChIJhaven');
  const [row] = linkRows(HAVEN.id);
  assert.equal(row.status, 'auto');
  assert.equal(row.source, 'auto');
  assert.equal(row.google_name, null, "Google's name is never stored");
  assert.equal(row.google_address, null, "Google's address is never stored");
  assert.equal(row.match_reason, 'name_and_address');
  const audited = db.rows('audit_events').find((r) => r.action === 'google_link_auto_linked');
  assert.ok(!('google_name' in audited.metadata) && !('google_address' in audited.metadata), 'nor in the audit log');
  // Admin views read them live
  const view = await links.getLocationLinks(HAVEN.id);
  assert.equal(view.live.google_name, 'Bistro de Haven');
  assert.equal(view.live.google_address, 'Spaarne 1, 2011 AA Haarlem, Nederland');
  assert.ok(auditActions().includes('google_link_auto_linked'));
  calls.length = 0;
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), 'ChIJhaven');
  assert.equal(calls.filter((c) => c.url.includes(':searchText')).length, 0, 'no new search once linked');

  // the business's saved listing (Soulfood -> Snelly) does not clearly match: pending, nothing shown
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(SOUL)), null);
  const [soul] = linkRows(SOUL.id);
  assert.equal(soul.status, 'pending');
  assert.equal(soul.source, 'business');
  assert.equal(soul.match_reason, 'address_only');
  assert.ok(auditActions().includes('google_link_suggested'));
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(SOUL)), null, 'still waiting for Admin');
  assert.equal(linkRows(SOUL.id).length, 1);
});

test('a rejected connection is never recreated; another clear match may be linked', async () => {
  searchResult = ['ChIJhaven'];
  await links.resolveStorePagePlaceId(storeLoc(HAVEN));
  const [row] = linkRows(HAVEN.id);
  const state = await links.decideLink(row.id, { decision: 'reject', note: 'Wrong branch' }, { adminId: 'admin-1' });
  assert.equal(state.live, null);
  assert.equal(state.history[0].status, 'rejected');
  assert.equal(state.history[0].decided_by, 'admin-1');
  assert.ok(auditActions().includes('google_link_rejected'));
  const rejectAudit = db.rows('audit_events').find((r) => r.action === 'google_link_rejected');
  assert.equal(rejectAudit.actor_type, 'admin');
  assert.equal(rejectAudit.reason, 'Wrong branch');

  gp._clearRatingCache();
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), null, 'Google still returns it first, but it is rejected');
  assert.equal(linkRows(HAVEN.id).length, 1, 'no new row for the rejected place');
  assert.equal(linkRows(HAVEN.id)[0].status, 'rejected');

  gp._clearRatingCache();
  searchResult = ['ChIJhaven', 'ChIJhaven2'];
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), 'ChIJhaven2');
  assert.equal(linkRows(HAVEN.id).find((r) => r.place_id === 'ChIJhaven').status, 'rejected');
});

test('Admin: approve a pending link (mirrored to the location), unlink it (not recreated), pick by hand (also a rejected one)', async () => {
  await links.resolveStorePagePlaceId(storeLoc(SOUL));
  const [pending] = linkRows(SOUL.id);
  let state = await links.decideLink(pending.id, { decision: 'approve' }, { adminId: 'admin-1' });
  assert.equal(state.live.place_id, 'ChIJsnelly');
  assert.equal(state.live.status, 'approved');
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(SOUL)), 'ChIJsnelly', 'Admin-approved links are shown');

  state = await links.decideLink(pending.id, { decision: 'unlink' }, { adminId: 'admin-1' });
  assert.equal(state.live, null);
  assert.equal(db.rows('locations').find((l) => l.id === SOUL.id).google_place_id, null, 'mirror cleared');
  searchResult = ['ChIJsnelly'];
  gp._clearRatingCache();
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(SOUL)), null);
  assert.equal(linkRows(SOUL.id).length, 1);

  // reject, then Admin deliberately links it by hand: approved again
  await links.decideLink(pending.id, { decision: 'reject' }, { adminId: 'admin-1' });
  assert.deepEqual(await links.linkPlaceManually(SOUL.id, 'ChIJsnelly', { adminId: 'admin-1' }), { ok: true });
  state = await links.getLocationLinks(SOUL.id);
  assert.equal(state.live.status, 'approved');
  assert.equal(linkRows(SOUL.id).find((r) => r.place_id === 'ChIJsnelly').google_name, null, 'a hand-picked link stores no Google name');
  assert.equal(db.rows('locations').find((l) => l.id === SOUL.id).google_place_id, 'ChIJsnelly');
  assert.ok(auditActions().includes('google_link_set_by_admin'));

  // a hand-picked new listing replaces the one in use
  assert.deepEqual(await links.linkPlaceManually(SOUL.id, 'ChIJknip0001', { adminId: 'admin-1' }), { ok: true });
  state = await links.getLocationLinks(SOUL.id);
  assert.equal(state.live.place_id, 'ChIJknip0001');
  assert.equal(linkRows(SOUL.id).find((r) => r.place_id === 'ChIJsnelly').status, 'unlinked');
  assert.equal(linkRows(SOUL.id).filter((r) => ['auto', 'approved'].includes(r.status)).length, 1);

  // invalid input
  assert.deepEqual(await links.linkPlaceManually(SOUL.id, 'bad id!'), { ok: false, error: 'invalid_place_id' });
  assert.deepEqual(await links.linkPlaceManually(SOUL.id, 'ChIJdoesnotexist'), { ok: false, error: 'place_not_found' });
  await assert.rejects(links.decideLink(pending.id, { decision: 'maybe' }), { code: 'invalid_decision' });

  // remove the listing in use
  assert.deepEqual(await links.linkPlaceManually(SOUL.id, null, { adminId: 'admin-1' }), { ok: true });
  assert.equal((await links.getLocationLinks(SOUL.id)).live, null);
});

test('queue lists one status with counts', async () => {
  searchResult = ['ChIJhaven'];
  await links.resolveStorePagePlaceId(storeLoc(HAVEN));
  await links.resolveStorePagePlaceId(storeLoc(SOUL));
  const q = await links.listLinks({ status: 'pending' });
  assert.equal(q.available, true);
  assert.equal(q.items.length, 1);
  assert.equal(q.items[0].place_id, 'ChIJsnelly');
  assert.equal(q.items[0].google_name, '"Snelly"SUR.IND.AFHAAL', 'queue shows the live Google name');
  assert.ok(db.rows('location_google_links').every((r) => r.google_name === null && r.google_address === null));
  assert.equal(q.counts.pending, 1);
  assert.equal(q.counts.auto, 1);
  await assert.rejects(links.listLinks({ status: 'nope' }), { code: 'invalid_status' });
});

test('before migration 253: the saved listing is only used when it clearly matches; switch off = no search', async () => {
  const missing = { code: 'PGRST205', message: "Could not find the table 'public.location_google_links' in the schema cache" };
  db.failNext = { location_google_links: { select: missing } };
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(SOUL)), null, 'Soulfood -> Snelly is not shown');
  db.failNext = { location_google_links: { select: missing } };
  db.rows('locations').find((l) => l.id === HAVEN.id).google_place_id = 'ChIJhaven';
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), 'ChIJhaven');
  assert.equal(db.rows('location_google_links').length, 0);
  db.failNext = { location_google_links: { select: missing } };
  await assert.rejects(links.decideLink('x', { decision: 'approve' }), { code: 'links_unavailable', status: 503 });

  db.failNext = {};
  db.rows('locations').find((l) => l.id === HAVEN.id).google_place_id = null;
  process.env.GOOGLE_PLACES_AUTO_LINK = 'off';
  searchResult = ['ChIJhaven'];
  calls.length = 0;
  assert.equal(await links.resolveStorePagePlaceId(storeLoc(HAVEN)), null);
  assert.equal(calls.length, 0);
  delete process.env.GOOGLE_PLACES_AUTO_LINK;
});
