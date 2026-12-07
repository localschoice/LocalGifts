/**
 * Store Page Social & Website Links V1.1 (client 7 Dec 2026): URL validation (https only, Instagram / Facebook domains), the one resolved
 * link list (fixed order, website-only, Google Maps fallback, nothing), and the save paths (business form through review once LIVE, Admin
 * directly) over the real Express routers with @supabase/supabase-js stubbed.
 * Run: node --test --experimental-test-module-mocks __tests__/storeLinks.test.js
 */
import test, { mock, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeSupabase } from './helpers/fakeSupabase.js';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
process.env.JWT_SECRET = 'test-secret';
process.env.MOLLIE_API_ACCESS_TOKEN = 'stub';

const fake = createFakeSupabase();
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => fake.client } });

const { normalizeSocialLink, sanitizeSocialLinks, resolveStoreLinks, mapsPlaceUrl } = await import('../lib/storeLinks.js');
const { default: express } = await import('express');
const { default: jwt } = await import('jsonwebtoken');
const { default: cookieParser } = await import('cookie-parser');
const { default: businessRouter } = await import('../routes/business.js');
const { default: adminRouter } = await import('../routes/admin.js');
const { default: lgRouter } = await import('../routes/lg.js');

// ─── Validation ─────────────────────────────────────────────────────────────

test('Instagram: typed forms become one https link on instagram.com', () => {
  assert.deepEqual(normalizeSocialLink('instagram', 'instagram.com/bistronoor'), { value: 'https://instagram.com/bistronoor' });
  assert.deepEqual(normalizeSocialLink('instagram', ' https://www.instagram.com/bistronoor/ '), { value: 'https://www.instagram.com/bistronoor' });
  assert.deepEqual(normalizeSocialLink('instagram', 'http://www.instagram.com/bistronoor'), { value: 'https://www.instagram.com/bistronoor' }, 'http is upgraded');
  assert.deepEqual(normalizeSocialLink('instagram', '@bistro.noor'), { value: 'https://instagram.com/bistro.noor' });
  assert.deepEqual(normalizeSocialLink('instagram', 'https://www.instagram.com/bistronoor/#top'), { value: 'https://www.instagram.com/bistronoor' });
  assert.deepEqual(normalizeSocialLink('instagram', ''), { value: null });
  assert.deepEqual(normalizeSocialLink('instagram', null), { value: null });
});

test('Facebook: own domains only, profile.php?id= kept', () => {
  assert.deepEqual(normalizeSocialLink('facebook', 'facebook.com/bistronoor'), { value: 'https://facebook.com/bistronoor' });
  assert.deepEqual(normalizeSocialLink('facebook', 'https://m.facebook.com/bistronoor/'), { value: 'https://m.facebook.com/bistronoor' });
  assert.deepEqual(normalizeSocialLink('facebook', 'https://www.facebook.com/profile.php?id=1000123'), { value: 'https://www.facebook.com/profile.php?id=1000123' });
  assert.deepEqual(normalizeSocialLink('facebook', 'fb.com/bistronoor'), { value: 'https://fb.com/bistronoor' });
});

test('unsafe, look-alike, home-page-only and malformed links are refused', () => {
  const badInstagram = [
    'javascript:alert(1)', 'data:text/html,x', 'ftp://instagram.com/x', 'https://instagram.com', 'https://instagram.com/', 'https://instagram.com.evil.nl/x',
    'https://evil.nl/instagram.com/x', 'https://notinstagram.com/x', 'https://facebook.com/x', 'https://user:pw@instagram.com/x', 'https://instagram.com:8443/x',
    'insta gram.com/x', 'https://cafe', `https://instagram.com/${'a'.repeat(600)}`, '@', '//instagram.com/x/../',
  ];
  for (const bad of badInstagram) assert.deepEqual(normalizeSocialLink('instagram', bad), { error: 'invalid_instagram' }, bad);
  for (const bad of ['https://facebook.com', 'https://instagram.com/x', 'https://facebook.co/x', 'mailto:a@facebook.com', 'https://xfacebook.com/x']) {
    assert.deepEqual(normalizeSocialLink('facebook', bad), { error: 'invalid_facebook' }, bad);
  }
  assert.deepEqual(normalizeSocialLink('tiktok', 'https://tiktok.com/@x'), { error: 'invalid_tiktok' }, 'unknown kind');
});

test('sanitizeSocialLinks: each bad field named, empties dropped, a clean tiktok from the older editor kept', () => {
  assert.deepEqual(sanitizeSocialLinks({ instagram: 'instagram.com/a', facebook: '' }), { value: { instagram: 'https://instagram.com/a' } });
  assert.deepEqual(sanitizeSocialLinks({ instagram: 'https://cafe', facebook: 'https://cafe' }), { errors: { instagram: 'invalid_instagram', facebook: 'invalid_facebook' } });
  assert.deepEqual(sanitizeSocialLinks(null), { value: {} });
  assert.deepEqual(sanitizeSocialLinks('x'), { errors: { social_links: 'invalid_social_links' } });
  assert.deepEqual(sanitizeSocialLinks(['x']), { errors: { social_links: 'invalid_social_links' } });
  assert.deepEqual(sanitizeSocialLinks({ tiktok: 'https://www.tiktok.com/@a', evil: 'javascript:x' }), { value: { tiktok: 'https://www.tiktok.com/@a' } });
  assert.deepEqual(sanitizeSocialLinks({ tiktok: 'https://cafe' }), { value: {} });
});

// ─── Resolution ─────────────────────────────────────────────────────────────

const MAPS = { placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4', googleMapsUri: 'https://maps.google.com/?cid=123456', name: 'Bistro Noor' };
const kinds = (r) => r.items.map((i) => i.kind);

test('fixed order Instagram, Facebook, Website, whatever order they are stored in', () => {
  const r = resolveStoreLinks({ website: 'bistronoor.nl', social_links: { facebook: 'facebook.com/b', instagram: 'instagram.com/b' }, maps: MAPS });
  assert.deepEqual(kinds(r), ['instagram', 'facebook', 'website']);
  assert.equal(r.fallback, false);
  assert.deepEqual(r.items.map((i) => i.url), ['https://instagram.com/b', 'https://facebook.com/b', 'https://bistronoor.nl']);
});

test('combinations: one social, website only, socials without website', () => {
  assert.deepEqual(kinds(resolveStoreLinks({ social_links: { facebook: 'facebook.com/b' }, website: 'b.nl' })), ['facebook', 'website']);
  assert.deepEqual(kinds(resolveStoreLinks({ website: 'https://b.nl', social_links: {}, maps: MAPS })), ['website'], 'no socials: website only, Maps not added');
  assert.deepEqual(kinds(resolveStoreLinks({ social_links: { instagram: 'instagram.com/b' }, maps: MAPS })), ['instagram'], 'Maps is only the no-social/no-website fallback');
  assert.equal(resolveStoreLinks({ website: 'http://b.nl' }).items[0].url, 'https://b.nl', 'an older http website is shown as https');
});

test('no socials and no website: the business own Google Maps place page; else nothing', () => {
  const r = resolveStoreLinks({ website: null, social_links: {}, maps: MAPS });
  assert.deepEqual(r, { items: [{ kind: 'maps', url: 'https://maps.google.com/?cid=123456' }], fallback: true });
  assert.deepEqual(resolveStoreLinks({ maps: { placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4', name: 'Bistro Noor' } }).items[0].url,
    'https://www.google.com/maps/search/?api=1&query=Bistro%20Noor&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4');
  assert.deepEqual(resolveStoreLinks({ website: '', social_links: {}, maps: null }), { items: [], fallback: false });
  assert.deepEqual(resolveStoreLinks({}), { items: [], fallback: false });
  // invalid stored values never become links, and never block the fallback
  assert.deepEqual(kinds(resolveStoreLinks({ website: 'javascript:alert(1)', social_links: { instagram: 'https://cafe', facebook: 'https://cafe' }, maps: MAPS })), ['maps']);
  assert.deepEqual(resolveStoreLinks({ social_links: 'x', website: 'not a site' }), { items: [], fallback: false });
});

test('mapsPlaceUrl: never a generic Maps page or a foreign host', () => {
  assert.equal(mapsPlaceUrl({ googleMapsUri: 'https://maps.google.com/' }), null, 'home page, no place id');
  assert.equal(mapsPlaceUrl({ googleMapsUri: 'https://evil.nl/maps?cid=1' }), null);
  assert.equal(mapsPlaceUrl({ googleMapsUri: 'http://maps.google.com/?cid=1' }), null, 'http refused');
  assert.equal(mapsPlaceUrl({ googleMapsUri: 'https://evil.nl/x', placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4', name: 'X' }).startsWith('https://www.google.com/maps/search/'), true, 'falls back to the place id');
  assert.equal(mapsPlaceUrl({ placeId: 'short' }), null);
  assert.equal(mapsPlaceUrl({ placeId: 'ChIJ<script>alert(1)</script>xx' }), null);
  assert.equal(mapsPlaceUrl({}), null);
});

// ─── Save paths + public page ───────────────────────────────────────────────

const L = 'aaaaaaaa-0000-4000-8000-000000000001';
const ADMIN_ID = 'eeeeeeee-0000-4000-8000-000000000005';
const seed = (onboarding_status = 'live') => {
  for (const key of Object.keys(fake.tables)) delete fake.tables[key];
  fake.seed('users', ['owner-a']);
  fake.seed('profile_roles', [{ profile_id: 'owner-a', role: 'partner' }]);
  fake.seed('partners', [{ id: 'p-a', profile_id: 'owner-a', onboarding_status, active: true }]);
  fake.seed('locations', [{
    id: L, partner_id: 'p-a', active: true, availability_state: 'live', timezone: 'Europe/Amsterdam', name: 'Bistro Noor', description_nl: 'Oud', description_en: 'Old',
    website: null, social_links: {}, contact: { phone: '020' }, opening_hours: {}, weekly_hours: null, images: [], coordinates: { lat: 52, lng: 4 }, category: 'Eat & Drink',
  }]);
  fake.seed('admin_users', [{ id: ADMIN_ID, disabled_at: null, role: 'admin' }]);
  fake.seed('gifts', []);
  fake.seed('gift_reviews', []);
};

let base;
let server;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/business', businessRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/lg', lgRouter);
  app.use((err, _req, res, _next) => { console.error(err); res.status(err.status || 500).json({ error: err.code ?? 'server' }); });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());
beforeEach(() => seed());

const owner = { authorization: 'Bearer user-owner-a' };
const admin = { authorization: `Bearer ${jwt.sign({ sub: ADMIN_ID, role: 'admin' }, process.env.JWT_SECRET)}` };
async function call(method, path, { headers = owner, body } = {}) {
  const res = await fetch(`${base}${path}`, { method, headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json };
}
const profilePath = `/api/business/locations/${L}/profile`;
const row = () => fake.rows('locations').find((l) => l.id === L);
const publicLinks = async () => (await call('GET', `/api/lg/locations/${L}`, { headers: {} })).json.store_links;
const pending = () => fake.rows('location_profile_change_requests').find((r) => r.status === 'pending') ?? null;

test('public page: no links and no linked Google listing = empty list (the page keeps the category tile)', async () => {
  assert.deepEqual(await publicLinks(), { items: [], fallback: false });
  const page = (await call('GET', `/api/lg/locations/${L}`, { headers: {} })).json;
  assert.equal('social_links' in page, false, 'only the resolved list is public');
});

test('business form: an invalid link is refused with a field error and nothing is staged', async () => {
  const res = await call('PATCH', profilePath, { body: { social_links: { instagram: 'https://evil.nl/x', facebook: 'facebook.com/b' } } });
  assert.equal(res.status, 400);
  assert.ok(res.json.errors.instagram);
  assert.equal(res.json.errors.facebook, undefined);
  assert.equal(pending(), null);
  assert.deepEqual(row().social_links, {});
});

test('LIVE business: new links wait for Admin like the website; after approval both placements get them', async () => {
  const res = await call('PATCH', profilePath, { body: { website: 'bistronoor.nl', social_links: { instagram: 'instagram.com/bistronoor', facebook: '' } } });
  assert.equal(res.status, 200);
  assert.deepEqual(pending().proposed_fields.social_links, { instagram: 'https://instagram.com/bistronoor' }, 'stored normalised');
  assert.equal(pending().proposed_fields.website, 'https://bistronoor.nl');
  assert.deepEqual(row().social_links, {}, 'public row unchanged until Admin accepts');
  assert.deepEqual((await publicLinks()).items, []);

  assert.equal((await call('POST', `/api/admin/profile-changes/${pending().id}/approve`, { headers: admin, body: {} })).status, 200);
  assert.deepEqual((await publicLinks()).items.map((i) => i.kind), ['instagram', 'website']);
});

test('business not yet LIVE (onboarding): links save directly and are optional', async () => {
  seed('draft');
  assert.equal((await call('PATCH', profilePath, { body: { social_links: { facebook: 'https://www.facebook.com/bistronoor' } } })).status, 200);
  assert.deepEqual(row().social_links, { facebook: 'https://www.facebook.com/bistronoor' });
  assert.equal((await call('PATCH', profilePath, { body: { social_links: {} } })).status, 200, 'removing every link is allowed');
  assert.deepEqual(row().social_links, {});
});

test('Admin: links saved directly, invalid ones refused, removal falls back', async () => {
  const path = `/api/admin/locations/${L}`;
  const bad = await call('PUT', path, { headers: admin, body: { social_links: { facebook: 'javascript:alert(1)' } } });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.errors.facebook);
  assert.equal((await call('PUT', path, { headers: admin, body: { website: 'not a website' } })).status, 400);

  assert.equal((await call('PUT', path, { headers: admin, body: { website: 'http://bistronoor.nl', social_links: { instagram: '@bistronoor', facebook: 'facebook.com/bistronoor' } } })).status, 200);
  assert.equal(row().website, 'https://bistronoor.nl');
  assert.deepEqual((await publicLinks()).items.map((i) => i.url), ['https://instagram.com/bistronoor', 'https://facebook.com/bistronoor', 'https://bistronoor.nl']);

  assert.equal((await call('PUT', path, { headers: admin, body: { website: '', social_links: {} } })).status, 200);
  assert.deepEqual(await publicLinks(), { items: [], fallback: false });
});
