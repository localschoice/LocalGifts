/**
 * __tests__/a4.http.test.js
 *
 * A4 over the real Express routers, controllers, services and middleware, with @supabase/supabase-js replaced by an in-memory stub
 * (helpers/fakeSupabase.js). SUPABASE_URL points at a closed local port as a second safety: nothing can reach production.
 * Run: node --test --experimental-test-module-mocks __tests__/a4.http.test.js
 */
import test, { mock, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeSupabase } from './helpers/fakeSupabase.js';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
process.env.JWT_SECRET = 'test-secret';
process.env.MOLLIE_API_ACCESS_TOKEN = 'stub';

const fake = createFakeSupabase();
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => fake.client } });

const { default: express } = await import('express');
const { default: jwt } = await import('jsonwebtoken');
const { default: cookieParser } = await import('cookie-parser');
const { default: businessRouter } = await import('../routes/business.js');
const { default: adminRouter } = await import('../routes/admin.js');
const { default: lgRouter } = await import('../routes/lg.js');

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const NOT_LIVE = 'cccccccc-0000-4000-8000-000000000003';
const ADMIN_MANAGED = 'dddddddd-0000-4000-8000-000000000004';
const ADMIN_ID = 'eeeeeeee-0000-4000-8000-000000000005';
const imgA = (n) => `https://stub.invalid/storage/v1/object/public/location-images/${A}/${n}.jpg`;
const imgB = (n) => `https://stub.invalid/storage/v1/object/public/location-images/${B}/${n}.jpg`;

fake.seed('users', ['owner-a', 'owner-b', 'owner-c']);
fake.seed('profile_roles', ['owner-a', 'owner-b', 'owner-c'].map((profile_id) => ({ profile_id, role: 'partner' })));
fake.seed('partners', [
  { id: 'p-a', profile_id: 'owner-a', onboarding_status: 'live', active: true },
  { id: 'p-b', profile_id: 'owner-b', onboarding_status: 'live', active: true },
  { id: 'p-c', profile_id: 'owner-c', onboarding_status: 'paid_awaiting_activation', active: true },
]);
const baseLocation = { active: true, availability_state: 'live', timezone: 'Europe/Amsterdam', image_meta: {}, opening_hours: { monday: '09:00-17:00' }, weekly_hours: null, last_published_menu_revision_id: null, coordinates: null, name: 'Test' };
fake.seed('locations', [
  { ...baseLocation, id: A, partner_id: 'p-a', images: [imgA(1), imgA(2), imgA(3)] },
  { ...baseLocation, id: B, partner_id: 'p-b', images: [imgB(1)] },
  { ...baseLocation, id: NOT_LIVE, partner_id: 'p-c', active: false, images: ['https://stub.invalid/private.jpg'] },
  { ...baseLocation, id: ADMIN_MANAGED, partner_id: null, images: [] },
]);
fake.seed('admin_users', [{ id: ADMIN_ID, disabled_at: null, role: 'admin' }]);
fake.seed('gifts', []);
fake.seed('gift_reviews', []);

let base;
let server;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/business', businessRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/lg', lgRouter);
  app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'server' }); });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

const owner = (who) => ({ authorization: `Bearer user-owner-${who}` });
const adminToken = jwt.sign({ sub: ADMIN_ID, role: 'admin' }, process.env.JWT_SECRET);
const admin = { authorization: `Bearer ${adminToken}` };

async function call(method, path, { headers = {}, body, form } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json };
}

const png = () => { const b = Buffer.alloc(64); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); b.writeUInt32BE(800, 16); b.writeUInt32BE(600, 20); return b; };
const imageForm = (buffer = png(), fields = {}, type = 'image/png') => {
  const form = new FormData();
  form.append('image', new Blob([buffer], { type }), 'photo.png');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
};

// Once LIVE, hours and gallery go through Admin review (approval.locationReview.test.js). These tests are about the A4 editing rules
// themselves, so they run as the same business before its go-live and the public reads stay on LIVE.
const beforeGoLive = async (fn) => {
  const partner = fake.rows('partners').find((p) => p.id === 'p-a');
  partner.onboarding_status = 'draft';
  try { return await fn(); } finally { partner.onboarding_status = 'live'; }
};

const WEEK = { monday: [{ open: '12:00', close: '15:00' }, { open: '17:00', close: '22:00' }], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };
const MENU = { categories: [{ id: 'c1', name: 'Lunch', items: [{ id: 'i1', name: 'Tosti', price_cents: 750 }] }] };

test('A4-01 hours save per location and keep the legacy column readable', async () => {
  const saved = await beforeGoLive(() => call('PUT', `/api/business/locations/${A}/hours`, { headers: owner('a'), body: { weekly_hours: WEEK, timezone: 'Europe/Amsterdam' } }));
  assert.equal(saved.status, 200);
  const row = fake.rows('locations').find((l) => l.id === A);
  assert.deepEqual(row.opening_hours, { monday: '12:00-22:00' });
  assert.equal(fake.rows('locations').find((l) => l.id === B).weekly_hours, null, 'other location untouched');
  const read = await call('GET', `/api/business/locations/${A}/hours`, { headers: owner('a') });
  assert.deepEqual(read.json.weekly_hours.monday, WEEK.monday);
});

test('A4-02 invalid hours and timezone rejected by the API', async () => {
  const bad = await call('PUT', `/api/business/locations/${A}/hours`, { headers: owner('a'), body: { weekly_hours: { ...WEEK, friday: [{ open: '12:00', close: '12:00' }] } } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.errors.friday, 'end_before_start');
  const overlap = await call('PUT', `/api/business/locations/${A}/hours`, { headers: owner('a'), body: { weekly_hours: { ...WEEK, friday: [{ open: '10:00', close: '13:00' }, { open: '12:00', close: '14:00' }] } } });
  assert.equal(overlap.json.errors.friday, 'periods_overlap');
  const zone = await call('PUT', `/api/business/locations/${A}/hours`, { headers: owner('a'), body: { weekly_hours: WEEK, timezone: 'Mars/Base' } });
  assert.equal(zone.status, 400);
});

test('an old one-range profile save cannot flatten per-day hours', async () => {
  const res = await beforeGoLive(() => call('PATCH', `/api/business/locations/${A}/profile`, { headers: owner('a'), body: { opening_hours: { monday: '08:00-09:00' }, website: 'https://a.test' } }));
  assert.equal(res.status, 200);
  assert.deepEqual(fake.rows('locations').find((l) => l.id === A).opening_hours, { monday: '12:00-22:00' });
});

test('A4-16/17 exceptions over the API, including overlap and edit/delete', async () => {
  const path = `/api/business/locations/${A}/special-dates`;
  const single = await call('POST', path, { headers: owner('a'), body: { date: '2026-12-25', closed: true, note: 'Kerst' } });
  assert.equal(single.status, 201);
  const dup = await call('POST', path, { headers: owner('a'), body: { date: '2026-12-25', closed: true } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.conflict.date, '2026-12-25');
  const range = await call('POST', path, { headers: owner('a'), body: { date: '2026-12-20', end_date: '2026-12-31', closed: true } });
  assert.equal(range.status, 201, 'range across a single date is fine');
  const overlap = await call('POST', path, { headers: owner('a'), body: { date: '2026-12-31', end_date: '2027-01-02', closed: true } });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.json.error, 'exception_overlap');
  assert.equal(overlap.json.conflict.end_date, '2026-12-31');
  const custom = await call('POST', path, { headers: owner('a'), body: { date: '2027-02-01', closed: false, periods: [{ open: '10:00', close: '12:00' }, { open: '13:00', close: '15:00' }] } });
  assert.equal(custom.status, 201);
  assert.equal(custom.json.open_time, '10:00');
  const noHours = await call('POST', path, { headers: owner('a'), body: { date: '2027-02-02', closed: false } });
  assert.equal(noHours.status, 400);
  const clash = await call('PATCH', `${path}/${custom.json.id}`, { headers: owner('a'), body: { date: '2026-12-25' } });
  assert.equal(clash.status, 409, 'an edit cannot create a duplicate');
  const edit = await call('PATCH', `${path}/${custom.json.id}`, { headers: owner('a'), body: { note: 'Kort open' } });
  assert.equal(edit.status, 200);
  assert.equal(edit.json.note, 'Kort open');
  assert.equal((await call('DELETE', `${path}/${custom.json.id}`, { headers: owner('a') })).status, 204);
  assert.deepEqual(fake.rows('locations').find((l) => l.id === A).opening_hours, { monday: '12:00-22:00' }, 'weekly hours unchanged by exceptions');
});

const PROTECTED = (loc) => [
  ['GET', `/locations/${loc}/hours`], ['PUT', `/locations/${loc}/hours`], ['GET', `/locations/${loc}/special-dates`], ['POST', `/locations/${loc}/special-dates`],
  ['GET', `/locations/${loc}/gallery`], ['POST', `/locations/${loc}/gallery`], ['PATCH', `/locations/${loc}/gallery`], ['PUT', `/locations/${loc}/gallery/order`],
  ['POST', `/locations/${loc}/gallery/replace`], ['DELETE', `/locations/${loc}/gallery`], ['GET', `/locations/${loc}/menu-photos`], ['POST', `/locations/${loc}/menu-photos`],
  ['PUT', `/locations/${loc}/menu-photos/order`], ['PATCH', `/locations/${loc}/menu-photos/x`], ['POST', `/locations/${loc}/menu-photos/x/replace`], ['DELETE', `/locations/${loc}/menu-photos/x`],
  ['GET', `/locations/${loc}/structured-menu`], ['POST', `/locations/${loc}/structured-menu/draft`], ['PUT', `/locations/${loc}/structured-menu/revisions/x`], ['POST', `/locations/${loc}/structured-menu/revisions/x/submit`],
];

test('A4-04/29 every merchant route refuses another business and anonymous callers', async () => {
  for (const [method, path] of PROTECTED(A)) {
    const body = method === 'GET' ? undefined : {};
    assert.equal((await call(method, `/api/business${path}`, { body })).status, 401, `anonymous ${method} ${path}`);
    assert.equal((await call(method, `/api/business${path}`, { headers: owner('b'), body })).status, 404, `other business ${method} ${path}`);
  }
});

test('A4-04/29 a business cannot touch another business\'s photo through its own location', async () => {
  const before = fake.storageCalls.length;
  const url = imgA(1);
  assert.equal((await call('DELETE', `/api/business/locations/${B}/gallery`, { headers: owner('b'), body: { url } })).status, 404);
  assert.equal((await call('DELETE', `/api/business/locations/${B}/profile/image`, { headers: owner('b'), body: { url } })).status, 404, 'the older delete route too');
  assert.equal((await call('PATCH', `/api/business/locations/${B}/gallery`, { headers: owner('b'), body: { url, category: 'x' } })).status, 404);
  assert.equal((await call('PATCH', `/api/business/locations/${B}/profile/image/cover`, { headers: owner('b'), body: { url } })).status, 404);
  assert.equal((await call('POST', `/api/business/locations/${B}/gallery/replace`, { headers: owner('b'), form: imageForm(png(), { url }) })).status, 404);
  assert.equal((await call('PUT', `/api/business/locations/${B}/gallery/order`, { headers: owner('b'), body: { urls: [url] } })).status, 409, 'cannot order in a foreign photo');
  assert.equal(fake.storageCalls.length, before, 'no storage call was made');
  assert.ok(fake.rows('locations').find((l) => l.id === A).images.includes(url));
});

test('A4-19 gallery management: upload, category, reorder, replace, delete', () => beforeGoLive(async () => {
  const path = `/api/business/locations/${A}/gallery`;
  const up = await call('POST', path, { headers: owner('a'), form: imageForm(png(), { category: 'Terras' }) });
  assert.equal(up.status, 201);
  assert.equal(up.json.photos.at(-1).category, 'Terras');
  assert.ok(fake.storageCalls.some((c) => c.op === 'upload' && c.bucket === 'location-images' && c.path.startsWith(`${A}/`)), 'stored inside this location\'s folder');

  const fakeImage = await call('POST', path, { headers: owner('a'), form: imageForm(Buffer.from('<svg><script>alert(1)</script></svg>'.padEnd(64)), {}, 'image/png') });
  assert.equal(fakeImage.status, 400);
  assert.equal(fakeImage.json.error, 'image_invalid_type');

  const wrongDeclared = await call('POST', path, { headers: owner('a'), form: imageForm(png(), {}, 'application/pdf') });
  assert.equal(wrongDeclared.status, 400, 'multer filter still refuses a bad declared type');

  const big = Buffer.concat([png(), Buffer.alloc(6 * 1024 * 1024)]);
  assert.equal((await call('POST', path, { headers: owner('a'), form: imageForm(big) })).status, 400);

  const urls = fake.rows('locations').find((l) => l.id === A).images;
  const moved = await call('PATCH', path, { headers: owner('a'), body: { url: urls[1], category: 'Interieur', alt: 'Zaal' } });
  assert.equal(moved.json.photos[1].alt, 'Zaal');
  const reversed = [...urls].reverse();
  assert.equal((await call('PUT', `${path}/order`, { headers: owner('a'), body: { urls: reversed } })).status, 200);
  assert.deepEqual(fake.rows('locations').find((l) => l.id === A).images, reversed);
  assert.equal((await call('PUT', `${path}/order`, { headers: owner('a'), body: { urls: reversed.slice(1) } })).status, 409, 'order must be complete');

  const target = reversed[reversed.length - 2];
  const replaced = await call('POST', `${path}/replace`, { headers: owner('a'), form: imageForm(png(), { url: target }) });
  assert.equal(replaced.status, 200);
  assert.equal(replaced.json.photos[reversed.length - 2].category, 'Interieur', 'position and category kept');
  assert.ok(fake.storageCalls.some((c) => c.op === 'remove' && c.paths[0].includes('2.jpg')), 'old file removed');
}));

test('A4-20 deleting the main photo promotes the next one; deleting all is safe', async () => {
  const path = `/api/business/locations/${A}/gallery`;
  const { images } = fake.rows('locations').find((l) => l.id === A);
  const [first, second] = images;
  await beforeGoLive(() => call('DELETE', path, { headers: owner('a'), body: { url: first } }));
  assert.equal(fake.rows('locations').find((l) => l.id === A).images[0], second);
  assert.equal(fake.rows('locations').find((l) => l.id === A).image_meta[first], undefined, 'details removed too');
  const store = await call('GET', `/api/lg/locations/${A}`);
  assert.equal(store.json.images[0], second);
  assert.equal(store.json.gallery[0].url, second);
  for (const url of [...fake.rows('locations').find((l) => l.id === A).images]) await beforeGoLive(() => call('DELETE', path, { headers: owner('a'), body: { url } }));
  const empty = await call('GET', `/api/lg/locations/${A}`);
  assert.deepEqual(empty.json.images, []);
  assert.deepEqual(empty.json.gallery, []);
});

test('A4-03 public gallery is that location\'s, with categories, and no internals leak', async () => {
  const row = fake.rows('locations').find((l) => l.id === B);
  row.image_meta = { [imgB(1)]: { category: 'Terras', alt: 'Terras aan zee' } };
  const res = await call('GET', `/api/lg/locations/${B}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.gallery, [{ url: imgB(1), category: 'Terras', alt: 'Terras aan zee' }]);
  for (const key of ['image_meta', 'partner', 'partner_id', 'location_special_dates', 'menu']) assert.equal(res.json[key], undefined, key);
});

test('A4-22 a non-LIVE business exposes nothing, by API or link', async () => {
  fake.seed('location_menu_photos', [{ id: 'priv', location_id: NOT_LIVE, category: 'Lunch', storage_path: `${NOT_LIVE}/x.jpg`, legacy_url: null, sort_order: 10 }]);
  fake.seed('lg_menu_revisions', [{ id: 'approved-private', location_id: NOT_LIVE, revision_number: 1, status: 'APPROVED', content: MENU, source: 'merchant' }]);
  fake.rows('locations').find((l) => l.id === NOT_LIVE).last_published_menu_revision_id = 'approved-private';
  const signsBefore = fake.storageCalls.filter((c) => c.op === 'sign').length;
  assert.equal((await call('GET', `/api/lg/locations/${NOT_LIVE}/menu`)).status, 404);
  assert.equal((await call('GET', `/api/lg/locations/${NOT_LIVE}`)).status, 404, 'inactive location has no page');
  assert.equal(fake.storageCalls.filter((c) => c.op === 'sign').length, signsBefore, 'no signed link was made');
});

test('A4-22 suspending a LIVE business hides both formats at once; the content stays stored', async () => {
  const live = fake.rows('locations').find((l) => l.id === B);
  fake.seed('location_menu_photos', [{ id: 'b-photo', location_id: B, category: 'Lunch', storage_path: `${B}/m.jpg`, legacy_url: null, sort_order: 10, alt_text: 'Lunchkaart' }]);
  assert.deepEqual((await call('GET', `/api/lg/locations/${B}/menu`)).json.formats, ['photos']);

  const partner = fake.rows('partners').find((p) => p.id === 'p-b');
  partner.active = false;
  assert.equal((await call('GET', `/api/lg/locations/${B}/menu`)).status, 404);
  const store = await call('GET', `/api/lg/locations/${B}`);
  assert.deepEqual(store.json.images, [], 'photos hidden');
  assert.deepEqual(store.json.gallery, []);
  assert.equal(store.json.has_menu, false);
  partner.active = true;

  live.availability_state = 'not_redeemable';
  assert.equal((await call('GET', `/api/lg/locations/${B}/menu`)).status, 404);
  live.availability_state = 'live';
  assert.equal(fake.rows('location_menu_photos').some((p) => p.id === 'b-photo'), true);
});

test('A4-21 Photo Menu editor: no review gate, private storage, owner-only', async () => {
  const path = `/api/business/locations/${A}/menu-photos`;
  const first = await call('POST', path, { headers: owner('a'), form: imageForm(png(), { category: 'Lunch' }) });
  assert.equal(first.status, 201);
  assert.ok(fake.storageCalls.some((c) => c.op === 'upload' && c.bucket === 'location-menu-photos' && c.path.startsWith(`${A}/`)));
  const second = await call('POST', path, { headers: owner('a'), form: imageForm(png(), { category: 'Diner' }) });
  const [one, two] = second.json.photos;
  assert.ok(one.url.includes('/sign/'), 'signed link, not a public URL');

  const pub = await call('GET', `/api/lg/locations/${A}/menu`);
  assert.deepEqual(pub.json.formats, ['photos'], 'public immediately, no review');
  assert.deepEqual(pub.json.photo_menu.categories.map((c) => c.name), ['Lunch', 'Diner']);
  assert.equal(pub.json.structured_menu, null);

  assert.equal((await call('PATCH', `${path}/${one.id}`, { headers: owner('a'), body: { category: 'Ontbijt' } })).json.photos[0].category, 'Ontbijt');
  const order = await call('PUT', `${path}/order`, { headers: owner('a'), body: { ids: [two.id, one.id] } });
  assert.equal(order.json.photos[0].id, two.id);
  assert.equal((await call('PUT', `${path}/order`, { headers: owner('a'), body: { ids: [two.id] } })).status, 409);
  assert.equal((await call('POST', `${path}/${one.id}/replace`, { headers: owner('a'), form: imageForm() })).status, 200);
  assert.equal((await call('POST', path, { headers: owner('a'), form: imageForm(Buffer.from('nope'.padEnd(64))) })).status, 400);

  // Own location, another business's photo id.
  assert.equal((await call('DELETE', `/api/business/locations/${B}/menu-photos/${one.id}`, { headers: owner('b') })).status, 404);
  assert.equal((await call('PATCH', `/api/business/locations/${B}/menu-photos/${one.id}`, { headers: owner('b'), body: { category: 'x' } })).status, 404);
  assert.equal((await call('POST', `/api/business/locations/${B}/menu-photos/${one.id}/replace`, { headers: owner('b'), form: imageForm() })).status, 404);

  assert.equal((await call('DELETE', `${path}/${two.id}`, { headers: owner('a') })).status, 200);
  assert.equal(fake.rows('location_menu_photos').some((p) => p.id === two.id), false);
});

test('a legacy public photo keeps showing and removing it also clears the old list', async () => {
  const url = `https://stub.invalid/storage/v1/object/public/location-menus/${ADMIN_MANAGED}/old.jpg`;
  fake.rows('locations').find((l) => l.id === ADMIN_MANAGED).menu = { images: [url], pdf_url: null, external_link: null };
  fake.seed('location_menu_photos', [{ id: 'legacy', location_id: ADMIN_MANAGED, category: '', storage_path: null, legacy_url: url, sort_order: 10 }]);
  const pub = await call('GET', `/api/lg/locations/${ADMIN_MANAGED}/menu`);
  assert.equal(pub.json.photo_menu.categories[0].photos[0].url, url);
  assert.equal(fake.storageCalls.filter((c) => c.op === 'sign' && c.paths.length === 0).length, 0);

  fake.rows('locations').find((l) => l.id === ADMIN_MANAGED).partner_id = 'p-b'; // the owner removes it
  const removed = await call('DELETE', `/api/business/locations/${ADMIN_MANAGED}/menu-photos/legacy`, { headers: owner('b') });
  assert.equal(removed.status, 200);
  assert.deepEqual(fake.rows('locations').find((l) => l.id === ADMIN_MANAGED).menu.images, [], 'gone from the old list too');
  assert.ok(fake.storageCalls.some((c) => c.op === 'remove' && c.bucket === 'location-menus' && c.paths[0].includes('old.jpg')));
  fake.rows('locations').find((l) => l.id === ADMIN_MANAGED).partner_id = null;
});

test('A4-14 the public Gifts list holds only published Gifts', async () => {
  fake.seed('gifts', [
    { id: 'g-pub', location_id: B, status: 'published', is_flexible_value: false, quantity_limit: null, quantity_sold: 0, sort_order: 1 },
    { id: 'g-draft', location_id: B, status: 'draft', is_flexible_value: false, quantity_limit: null, quantity_sold: 0, sort_order: 2 },
    { id: 'g-paused', location_id: B, status: 'paused', is_flexible_value: false, quantity_limit: null, quantity_sold: 0, sort_order: 3 },
  ]);
  const res = await call('GET', `/api/lg/locations/${B}`);
  assert.deepEqual(res.json.gifts.map((g) => g.id), ['g-pub']);
});

test('order slots and Open now use split hours, exceptions and the location timezone', async () => {
  const { isLocationOpenNow, isLocationOpenOnDate, generateSlotTimes } = await import('../services/fulfilment.service.js');
  const location = { timezone: 'Europe/Amsterdam', weekly_hours: { ...WEEK }, fulfilment_slot_interval_minutes: 60, fulfilment_prep_minutes: 0, special_dates: [{ date: '2026-12-28', end_date: '2026-12-29', closed: true }] };
  const monday = '2026-12-21';
  assert.deepEqual(generateSlotTimes(location, monday, new Date('2026-12-20T09:00:00Z')), ['12:00', '13:00', '14:00', '17:00', '18:00', '19:00', '20:00', '21:00'], 'no slots in the lunch gap');
  assert.deepEqual(generateSlotTimes(location, '2026-12-28', new Date('2026-12-20T09:00:00Z')), [], 'closed range');
  assert.equal(isLocationOpenNow(location, new Date('2026-12-21T12:00:00Z')), true);
  assert.equal(isLocationOpenNow(location, new Date('2026-12-21T15:00:00Z')), false, 'lunch gap');
  assert.equal(isLocationOpenOnDate(location, monday), true);
  assert.equal(isLocationOpenOnDate(location, monday, '16:00'), false);
  assert.equal(isLocationOpenOnDate(location, '2026-12-22'), false, 'closed weekday');
  assert.equal(isLocationOpenOnDate({ opening_hours: { monday: '09:00-17:00' } }, monday, '10:00'), true, 'legacy shape keeps working');
});

test('a Locals Choice reader sees ranges as exact dates and keeps opening_hours strings', async () => {
  const rows = fake.rows('locations');
  const location = rows.find((l) => l.id === A);
  fake.seed('location_special_dates', [{ id: 'future', location_id: A, date: '2099-01-01', end_date: '2099-01-03', closed: true, open_time: null, close_time: null, periods: null, note: 'x' }]);
  assert.equal(typeof location.opening_hours.monday, 'string');
  const { expandExceptionsByDate } = await import('../lib/openingHours.js');
  assert.deepEqual(expandExceptionsByDate(fake.rows('location_special_dates').filter((d) => d.id === 'future'), '2099-01-02').map((d) => d.date), ['2099-01-02', '2099-01-03']);
});

let revisionId;
let contentHash;

test('A4-06 a draft is private and holds categories, items and cents', async () => {
  const path = `/api/business/locations/${A}/structured-menu`;
  const draft = await call('POST', `${path}/draft`, { headers: owner('a') });
  assert.equal(draft.status, 200);
  revisionId = draft.json.id;
  assert.equal((await call('POST', `${path}/draft`, { headers: owner('a') })).json.id, revisionId, 'calling again returns the same draft');

  const saved = await call('PUT', `${path}/revisions/${revisionId}`, { headers: owner('a'), body: { content: MENU, expected_updated_at: draft.json.updated_at } });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.content.categories[0].items[0].price_cents, 750);
  assert.equal(saved.json.counts.items, 1);

  const stale = await call('PUT', `${path}/revisions/${revisionId}`, { headers: owner('a'), body: { content: MENU, expected_updated_at: draft.json.updated_at } });
  assert.equal(stale.status, 409, 'second tab cannot overwrite');
  const badPrice = await call('PUT', `${path}/revisions/${revisionId}`, { headers: owner('a'), body: { content: { categories: [{ name: 'x', items: [{ name: 'y', price_cents: 1.5 }] }] } } });
  assert.equal(badPrice.status, 422);
  assert.equal(badPrice.json.errors[0].code, 'price_invalid');

  const pub = await call('GET', `/api/lg/locations/${A}/menu`);
  assert.equal(pub.json.structured_menu, null, 'draft is not public');
  assert.ok(!pub.json.formats.includes('list'));
});

test('A4-07 submit needs confirmation, freezes, and later edits go to a new draft', async () => {
  const path = `/api/business/locations/${A}/structured-menu`;
  assert.equal((await call('POST', `${path}/revisions/${revisionId}/submit`, { headers: owner('a'), body: {} })).status, 422);
  assert.equal((await call('POST', `${path}/revisions/${revisionId}/submit`, { headers: owner('a'), body: { confirmed: 'yes' } })).status, 422);
  const other = await call('POST', `/api/business/locations/${B}/structured-menu/revisions/${revisionId}/submit`, { headers: owner('b'), body: { confirmed: true } });
  assert.equal(other.status, 404, 'cannot submit another business\'s revision');

  const submitted = await call('POST', `${path}/revisions/${revisionId}/submit`, { headers: owner('a'), body: { confirmed: true } });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.json.status, 'IN_REVIEW');
  assert.equal(submitted.json.submitted_by, 'owner-a');
  assert.ok(submitted.json.submitted_at);
  contentHash = submitted.json.content_hash;
  assert.equal(contentHash.length, 64);

  assert.equal((await call('POST', `${path}/revisions/${revisionId}/submit`, { headers: owner('a'), body: { confirmed: true } })).status, 409, 'double submit');
  assert.equal((await call('PUT', `${path}/revisions/${revisionId}`, { headers: owner('a'), body: { content: MENU } })).status, 409, 'frozen');

  const newDraft = await call('POST', `${path}/draft`, { headers: owner('a') });
  assert.notEqual(newDraft.json.id, revisionId);
  assert.equal(newDraft.json.revision_number, 2);
  assert.equal(newDraft.json.based_on_revision_id, revisionId);
  await call('PUT', `${path}/revisions/${newDraft.json.id}`, { headers: owner('a'), body: { content: { categories: [{ id: 'c', name: 'Nieuw', items: [{ id: 'n', name: 'Nieuw item', price_cents: 100 }] }] } } });
  const blocked = await call('POST', `${path}/revisions/${newDraft.json.id}/submit`, { headers: owner('a'), body: { confirmed: true } });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.error, 'review_already_open');
  const review = await call('GET', `/api/admin/menu-reviews/${revisionId}`, { headers: admin });
  assert.equal(review.json.revision.content.categories[0].name, 'Lunch', 'Admin still sees the frozen content');
});

test('forged Admin actions are refused', async () => {
  const path = `/api/admin/menu-reviews/${revisionId}`;
  const body = { expected_content_hash: contentHash };
  assert.equal((await call('POST', `${path}/approve`, { body })).status, 401, 'no token');
  assert.equal((await call('POST', `${path}/approve`, { headers: { authorization: 'Bearer not-a-jwt' }, body })).status, 401);
  const forgedSecret = jwt.sign({ sub: ADMIN_ID, role: 'admin' }, 'wrong-secret');
  assert.equal((await call('POST', `${path}/approve`, { headers: { authorization: `Bearer ${forgedSecret}` }, body })).status, 401, 'forged signature');
  const notAdmin = jwt.sign({ sub: 'x', role: 'partner' }, process.env.JWT_SECRET);
  assert.equal((await call('POST', `${path}/approve`, { headers: { authorization: `Bearer ${notAdmin}` }, body })).status, 403, 'wrong role');
  assert.equal((await call('POST', `${path}/approve`, { headers: owner('a'), body })).status, 401, 'a merchant session is not Admin');
  assert.equal((await call('GET', '/api/admin/menu-reviews')).status, 401);

  assert.equal((await call('POST', `${path}/approve`, { headers: admin, body: {} })).status, 409, 'hash required');
  assert.equal((await call('POST', `${path}/approve`, { headers: admin, body: { expected_content_hash: 'wrong' } })).status, 409, 'different content');
  assert.equal((await call('POST', `/api/admin/menu-reviews/00000000-0000-4000-8000-000000000000/approve`, { headers: admin, body })).status, 404);
  assert.equal(fake.rows('lg_menu_revisions').find((r) => r.id === revisionId).status, 'IN_REVIEW');
});

test('A4-08/25 Changes Required needs feedback, publishes nothing, keeps the photo menu', async () => {
  const path = `/api/admin/menu-reviews/${revisionId}`;
  const before = await call('GET', `/api/lg/locations/${A}/menu`);
  assert.equal((await call('POST', `${path}/request-changes`, { headers: admin, body: { expected_content_hash: contentHash } })).status, 400);
  assert.equal((await call('POST', `${path}/request-changes`, { headers: admin, body: { feedback: '   ', expected_content_hash: contentHash } })).status, 400);
  const res = await call('POST', `${path}/request-changes`, { headers: admin, body: { feedback: 'Controleer de prijzen', expected_content_hash: contentHash, reviewed_by: 'forged-admin' } });
  assert.equal(res.status, 200);
  const row = fake.rows('lg_menu_revisions').find((r) => r.id === revisionId);
  assert.equal(row.status, 'CHANGES_REQUIRED');
  assert.equal(row.reviewed_by, ADMIN_ID, 'identity comes from the token, not the body');
  assert.equal(row.feedback, 'Controleer de prijzen');
  assert.deepEqual((await call('GET', `/api/lg/locations/${A}/menu`)).json, before.json, 'public payload unchanged');
  assert.equal((await call('POST', `${path}/approve`, { headers: admin, body: { expected_content_hash: contentHash } })).status, 409, 'cannot approve after');

  const state = await call('GET', `/api/business/locations/${A}/structured-menu`, { headers: owner('a') });
  assert.equal(state.json.changes_required.feedback, 'Controleer de prijzen', 'business sees the feedback');
  assert.ok(state.json.draft, 'and a new editable draft');
  assert.equal(fake.rows('audit_events')?.some((e) => e.action === 'menu_revision_changes_requested'), true, 'audited');
});

test('A4-09/10/30 approve on LIVE publishes the exact revision; customers can switch formats', async () => {
  const merchant = `/api/business/locations/${A}/structured-menu`;
  const state = await call('GET', merchant, { headers: owner('a') });
  const draft = state.json.draft;
  await call('PUT', `${merchant}/revisions/${draft.id}`, { headers: owner('a'), body: { content: MENU } });
  const sub = await call('POST', `${merchant}/revisions/${draft.id}/submit`, { headers: owner('a'), body: { confirmed: true } });
  const decision = await call('POST', `/api/admin/menu-reviews/${draft.id}/approve`, { headers: admin, body: { expected_content_hash: sub.json.content_hash } });
  assert.equal(decision.status, 200);
  assert.equal(decision.json.status, 'PUBLISHED');
  assert.equal(decision.json.business_live, true);
  const pub = await call('GET', `/api/lg/locations/${A}/menu`);
  assert.deepEqual(pub.json.formats, ['photos', 'list']);
  assert.equal(pub.json.structured_menu.revision_id, draft.id);
  assert.equal(pub.json.structured_menu.categories[0].items[0].price_cents, 750);
  assert.equal(pub.json.items[0].price, 7.5, 'older client shape');
  assert.equal(fake.rows('audit_events').some((e) => e.action === 'menu_revision_approved' && e.actor_id === ADMIN_ID), true);
});

test('A4-11 later edits and a rejected v-next leave the published menu alone', async () => {
  const merchant = `/api/business/locations/${A}/structured-menu`;
  const published = (await call('GET', `/api/lg/locations/${A}/menu`)).json.structured_menu;
  const draft = (await call('POST', `${merchant}/draft`, { headers: owner('a') })).json;
  await call('PUT', `${merchant}/revisions/${draft.id}`, { headers: owner('a'), body: { content: { categories: [{ id: 'z', name: 'Anders', items: [{ id: 'q', name: 'Anders', price_cents: 1 }] }] } } });
  assert.deepEqual((await call('GET', `/api/lg/locations/${A}/menu`)).json.structured_menu, published, 'draft');
  const sub = await call('POST', `${merchant}/revisions/${draft.id}/submit`, { headers: owner('a'), body: { confirmed: true } });
  assert.deepEqual((await call('GET', `/api/lg/locations/${A}/menu`)).json.structured_menu, published, 'in review');
  await call('POST', `/api/admin/menu-reviews/${draft.id}/request-changes`, { headers: admin, body: { feedback: 'Nee', expected_content_hash: sub.json.content_hash } });
  assert.deepEqual((await call('GET', `/api/lg/locations/${A}/menu`)).json.structured_menu, published, 'changes required');
});

test('A4-09 approve on non-LIVE stays private; A4-12 onboarding status untouched', async () => {
  const before = fake.rows('partners').find((p) => p.id === 'p-c').onboarding_status;
  const hash = 'h'.repeat(64);
  fake.seed('lg_menu_revisions', [{ id: 'nl-rev', location_id: NOT_LIVE, revision_number: 2, status: 'IN_REVIEW', content: MENU, content_hash: hash, source: 'merchant', submitted_at: new Date().toISOString() }]);
  const review = await call('GET', '/api/admin/menu-reviews/nl-rev', { headers: admin });
  assert.equal(review.json.location.business_live, false);
  const res = await call('POST', '/api/admin/menu-reviews/nl-rev/approve', { headers: admin, body: { expected_content_hash: hash } });
  assert.equal(res.json.status, 'APPROVED');
  assert.equal(res.json.business_live, false);
  assert.equal(fake.rows('partners').find((p) => p.id === 'p-c').onboarding_status, before);
  assert.equal((await call('GET', `/api/lg/locations/${NOT_LIVE}/menu`)).status, 404);
  const list = await call('GET', '/api/admin/menu-reviews?status=APPROVED', { headers: admin });
  assert.ok(list.json.data.some((r) => r.id === 'nl-rev'));
});
