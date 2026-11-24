/**
 * Client rule: approved business details stay unchanged on the live platform until Admin accepts. Over the real Express routers, controllers
 * and services, with @supabase/supabase-js stubbed (helpers/fakeSupabase.js) and SUPABASE_URL on a closed local port.
 * Run: node --test --experimental-test-module-mocks __tests__/approval.locationReview.test.js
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

const { default: express } = await import('express');
const { default: jwt } = await import('jsonwebtoken');
const { default: cookieParser } = await import('cookie-parser');
const { default: businessRouter } = await import('../routes/business.js');
const { default: adminRouter } = await import('../routes/admin.js');
const { default: lgRouter } = await import('../routes/lg.js');
const { sameFieldValue } = await import('../services/changeRequest.stage.js');
const onboarding = await import('../services/business.onboarding.service.js');

const L = 'aaaaaaaa-0000-4000-8000-000000000001';
const ADMIN_ID = 'eeeeeeee-0000-4000-8000-000000000005';
const img = (n) => `https://stub.invalid/storage/v1/object/public/location-images/${L}/${n}.jpg`;
const WEEK = { monday: [{ open: '12:00', close: '15:00' }], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };

const seed = () => {
  for (const key of Object.keys(fake.tables)) delete fake.tables[key];
  fake.storageCalls.length = 0;
  fake.seed('users', ['owner-a']);
  fake.seed('profile_roles', [{ profile_id: 'owner-a', role: 'partner' }]);
  fake.seed('partners', [{ id: 'p-a', profile_id: 'owner-a', onboarding_status: 'live', active: true }]);
  fake.seed('locations', [{
    id: L, partner_id: 'p-a', active: true, availability_state: 'live', timezone: 'Europe/Amsterdam', name: 'Bistro Noor', description_nl: 'Oud', description_en: 'Old', website: 'https://old.test',
    contact: { phone: '020', email: 'a@b.test' }, opening_hours: { monday: '09:00-17:00' }, weekly_hours: null, images: [img(1), img(2)], image_meta: { [img(1)]: { category: 'Terras', alt: '' } }, cuisine_tags: null,
    coordinates: { lat: 52, lng: 4 }, last_published_menu_revision_id: null,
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
beforeEach(seed);

const owner = { authorization: 'Bearer user-owner-a' };
const admin = { authorization: `Bearer ${jwt.sign({ sub: ADMIN_ID, role: 'admin' }, process.env.JWT_SECRET)}` };

async function call(method, path, { headers = owner, body, form } = {}) {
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
const photoForm = (fields = {}) => {
  const form = new FormData();
  form.append('image', new Blob([png()], { type: 'image/png' }), 'photo.png');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
};

const profilePath = `/api/business/locations/${L}/profile`;
const galleryPath = `/api/business/locations/${L}/gallery`;
const hoursPath = `/api/business/locations/${L}/hours`;
const row = () => fake.rows('locations').find((l) => l.id === L);
const requests = () => fake.rows('location_profile_change_requests');
const active = () => requests().find((r) => ['pending', 'changes_requested'].includes(r.status)) ?? null;
const publicPage = async () => (await call('GET', `/api/lg/locations/${L}`, { headers: {} })).json;
const approve = (id = active().id, body = {}) => call('POST', `/api/admin/profile-changes/${id}/approve`, { headers: admin, body });
const reject = (id = active().id, note = 'Nee') => call('POST', `/api/admin/profile-changes/${id}/reject`, { headers: admin, body: { note } });
const removed = () => fake.storageCalls.filter((c) => c.op === 'remove').flatMap((c) => c.paths);
const setStatus = (onboarding_status) => { fake.rows('partners')[0].onboarding_status = onboarding_status; };

test('every customer-visible field of the form waits for Admin; the public page keeps the approved value', async () => {
  const res = await call('PATCH', profilePath, { body: { description_nl: 'Nieuw', description_en: 'New', website: 'https://new.test', contact: { phone: '030', email: 'a@b.test' }, cuisine_tags: ['italian'] } });
  assert.equal(res.status, 200);
  assert.equal(res.json.pending_change_request.status, 'pending');
  assert.deepEqual(Object.keys(active().proposed_fields).sort(), ['contact', 'cuisine_tags', 'description_en', 'description_nl', 'website']);
  assert.equal(active().previous_fields.description_nl, 'Oud');

  assert.equal(row().description_nl, 'Oud');
  assert.equal(row().website, 'https://old.test');
  const page = await publicPage();
  assert.equal(page.description_nl, 'Oud');
  assert.equal(page.website, 'https://old.test');

  assert.equal((await approve()).status, 200);
  assert.equal(row().description_nl, 'Nieuw');
  assert.equal((await publicPage()).description_en, 'New');
  assert.equal(requests()[0].status, 'approved');
  assert.equal(requests()[0].resolved_by, ADMIN_ID);
});

test('rejecting discards the proposal and nothing on the location changes', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  assert.equal((await reject()).status, 200);
  assert.equal(row().description_nl, 'Oud');
  assert.equal(requests()[0].status, 'rejected');
  assert.equal(requests()[0].decision_note, 'Nee');
});

test('the merchant reads the proposal back; only the merchant', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  const own = (await call('GET', profilePath)).json;
  assert.equal(own.description_nl, 'Oud', 'the row itself stays the live value');
  assert.equal(own.pending_change.fields.description_nl, 'Nieuw');
  assert.equal(own.pending_change.status, 'pending');
  assert.equal(JSON.stringify(await publicPage()).includes('Nieuw'), false);
});

test('`active` is operational and stays instant, also next to a reviewed field', async () => {
  await call('PATCH', profilePath, { body: { active: false, description_nl: 'Nieuw' } });
  assert.equal(row().active, false);
  assert.equal(row().description_nl, 'Oud');
  assert.ok(active());
});

test('re-saving unchanged values opens no review, whatever the key order or empty spelling', async () => {
  const res = await call('PATCH', profilePath, { body: { description_nl: 'Oud', contact: { email: 'a@b.test', phone: '020' }, cuisine_tags: [], website: 'https://old.test', coordinates: { lng: 4, lat: 52 } } });
  assert.equal(res.status, 200);
  assert.equal(res.json.pending_change_request, null);
  assert.equal(requests().length, 0);
});

test('an unchanged pin on a live business does not propose a new city', async () => {
  fake.seed('cities', [{ id: 'city-near', name: 'Dichtbij', active: true, coordinates: { lat: 52, lng: 4 } }]);
  row().city_id = 'city-admin-set';
  await call('PATCH', profilePath, { body: { coordinates: { lat: 52, lng: 4 }, description_nl: 'Nieuw' } });
  assert.deepEqual(Object.keys(active().proposed_fields), ['description_nl']);
});

test('sameFieldValue: jsonb order and empties are equal, real differences are not', () => {
  assert.ok(sameFieldValue({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }));
  assert.ok(sameFieldValue(null, ''));
  assert.ok(sameFieldValue([], null));
  assert.ok(sameFieldValue({ phone: undefined }, {}));
  assert.equal(sameFieldValue(['a', 'b'], ['b', 'a']), false, 'order of a list is real');
  assert.equal(sameFieldValue({ a: 1 }, { a: 2 }), false);
  assert.equal(sameFieldValue(0, null), false, 'zero is a value');
  assert.equal(sameFieldValue(false, null), false);
});

test('edits merge into the one open request and keep the first baseline', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Een' } });
  await call('PATCH', profilePath, { body: { description_nl: 'Twee', website: 'https://two.test' } });
  assert.equal(requests().length, 1);
  assert.equal(active().proposed_fields.description_nl, 'Twee');
  assert.equal(active().previous_fields.description_nl, 'Oud');
  assert.equal(active().previous_fields.website, 'https://old.test');
});

test('two saves at the same moment: neither is lost and there is still one request', async () => {
  const results = await Promise.all([
    call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } }),
    call('PATCH', profilePath, { body: { website: 'https://new.test' } }),
  ]);
  assert.deepEqual(results.map((r) => r.status), [200, 200]);
  assert.equal(requests().length, 1);
  assert.deepEqual(Object.keys(active().proposed_fields).sort(), ['description_nl', 'website']);
});

test('a form that only knows live values cannot silently cancel a pending change', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  await call('PATCH', profilePath, { body: { description_nl: 'Oud', website: 'https://new.test' } }); // the Locals Choice editor posts its whole form
  assert.equal(active().proposed_fields.description_nl, 'Nieuw');
  assert.equal(active().proposed_fields.website, 'https://new.test');
});

test('a form filled from the request can take a field back, and the last one withdraws it', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw', website: 'https://new.test' } });
  const id = active().id;
  await call('PATCH', profilePath, { body: { description_nl: 'Oud', website: 'https://new.test', pending_change_id: id } });
  assert.deepEqual(Object.keys(active().proposed_fields), ['website']);
  assert.equal('description_nl' in active().previous_fields, false);

  const res = await call('PATCH', profilePath, { body: { description_nl: 'Oud', website: 'https://old.test', pending_change_id: id } });
  assert.equal(res.json.pending_change_request, null);
  assert.equal(active(), null);
  assert.equal(requests()[0].status, 'rejected');
  assert.equal(requests()[0].decision_note, 'Withdrawn by the business');
  assert.ok(requests()[0].dismissed_at, 'nothing for the business to dismiss');
  assert.equal(fake.rows('audit_events').some((a) => a.action === 'profile_change_withdrawn'), true);
});

test('a stale form id does not count as a revert', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  await call('PATCH', profilePath, { body: { description_nl: 'Oud', pending_change_id: 'another-request' } });
  assert.equal(active().proposed_fields.description_nl, 'Nieuw');
});

test('changes requested: the note stays until a real edit, which reopens the same request', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  const { id } = active();
  await call('POST', `/api/admin/profile-changes/${id}/request-changes`, { headers: admin, body: { note: 'Te kort' } });

  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw', pending_change_id: id } });
  assert.equal(active().status, 'changes_requested', 'saving the same value is not a resubmit');
  assert.equal(active().decision_note, 'Te kort');

  await call('PATCH', profilePath, { body: { description_nl: 'Langer', pending_change_id: id } });
  assert.equal(active().id, id);
  assert.equal(active().status, 'pending');
  assert.equal(active().decision_note, null);
});

test('Admin approves what Admin saw: an edit that lands first is refused, not published unseen', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Gezien' } });
  const { id, updated_at: seen } = active();
  await new Promise((r) => setTimeout(r, 5));
  await call('PATCH', profilePath, { body: { description_nl: 'Niet gezien' } });

  const res = await approve(id, { expected_updated_at: seen });
  assert.equal(res.status, 409);
  assert.equal(res.json.code, 'request_changed');
  assert.match(res.json.message, /changed this request/, 'the Admin app shows `message`');
  assert.equal(row().description_nl, 'Oud');
  assert.equal(active().status, 'pending');

  assert.equal((await approve(id, { expected_updated_at: active().updated_at })).status, 200);
  assert.equal(row().description_nl, 'Niet gezien');
});

test('approving twice applies once', async () => {
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  const { id } = active();
  assert.deepEqual((await Promise.all([approve(id), approve(id)])).map((r) => r.status).sort(), [200, 409]);
  assert.equal(fake.rows('audit_events').filter((a) => a.action === 'profile_change_approved').length, 1);
});

test('before go-live nothing is staged; the pre-live lock lists are unchanged', async () => {
  setStatus('draft');
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  assert.equal(row().description_nl, 'Nieuw');
  assert.equal(requests().length, 0);

  setStatus('approved_awaiting_payment');
  assert.equal((await call('PATCH', profilePath, { body: { description_en: 'New' } })).status, 200, 'description stays editable while awaiting payment');
  assert.equal(row().description_en, 'New');
  assert.equal((await call('PATCH', profilePath, { body: { name: 'Andere naam' } })).status, 409, 'name stays locked');

  assert.deepEqual(onboarding.MATERIAL_LOCATION_FIELDS, ['name', 'kvk_number', 'category', 'main_category_id', 'address', 'city_id', 'coordinates']);
  assert.equal(onboarding.REVIEW_LOCATION_FIELDS.includes('description_nl'), false, 'Confirm Go Live must not compare the description');
  assert.ok(onboarding.MATERIAL_LOCATION_FIELDS.every((f) => onboarding.REVIEWED_LOCATION_FIELDS.includes(f)));
});

// ─── A4: weekly hours ───────────────────────────────────────────────────────

test('weekly hours wait for Admin; the merchant sees the proposal, customers the approved week', async () => {
  const saved = await call('PUT', hoursPath, { body: { weekly_hours: WEEK } });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.pending_review, true);
  assert.equal(row().weekly_hours, null);
  assert.deepEqual(row().opening_hours, { monday: '09:00-17:00' });
  assert.equal(JSON.stringify((await publicPage())).includes('12:00'), false);

  const own = await call('GET', hoursPath);
  assert.equal(own.json.pending_review, true);
  assert.deepEqual(own.json.weekly_hours.monday, WEEK.monday);

  await approve();
  assert.deepEqual(row().weekly_hours.monday, WEEK.monday);
  assert.deepEqual(row().opening_hours, { monday: '12:00-15:00' });
  assert.equal((await call('GET', hoursPath)).json.pending_review, false);
});

test('the time zone is a technical setting and applies at once, also with staged hours', async () => {
  await call('PUT', hoursPath, { body: { weekly_hours: WEEK, timezone: 'Europe/Brussels' } });
  assert.equal(row().timezone, 'Europe/Brussels');
  assert.equal('timezone' in active().proposed_fields, false);
});

test('saving the same week opens nothing, including for a location still on one-range hours', async () => {
  const sameWeek = { ...WEEK, monday: [{ open: '09:00', close: '17:00' }] };
  const saved = await call('PUT', hoursPath, { body: { weekly_hours: sameWeek } });
  assert.equal(saved.json.pending_review, false);
  assert.equal(requests().length, 0);
});

test('setting the week back to the approved one withdraws the proposal', async () => {
  await call('PUT', hoursPath, { body: { weekly_hours: WEEK } });
  const back = await call('PUT', hoursPath, { body: { weekly_hours: { ...WEEK, monday: [{ open: '09:00', close: '17:00' }] } } });
  assert.equal(back.json.pending_review, false);
  assert.equal(active(), null);
});

test('hours of a business before go-live save at once', async () => {
  setStatus('draft');
  assert.equal((await call('PUT', hoursPath, { body: { weekly_hours: WEEK } })).json.pending_review, false);
  assert.deepEqual(row().weekly_hours.monday, WEEK.monday);
});

test('dated exceptions stay instant on a live business, and do not touch the weekly hours', async () => {
  const res = await call('POST', `/api/business/locations/${L}/special-dates`, { body: { date: '2026-12-25', closed: true } });
  assert.equal(res.status, 201);
  assert.equal(requests().length, 0);
  assert.equal(fake.rows('location_special_dates').length, 1);
});

// ─── A4: gallery ────────────────────────────────────────────────────────────

test('a new photo waits for Admin: the merchant sees it marked, the public gallery does not', async () => {
  const up = await call('POST', galleryPath, { form: photoForm({ category: 'Interieur' }) });
  assert.equal(up.status, 201);
  assert.equal(up.json.photos.length, 3);
  assert.deepEqual(row().images, [img(1), img(2)]);
  assert.equal((await publicPage()).gallery.length, 2);

  const own = (await call('GET', galleryPath)).json;
  assert.equal(own.pending_review, true);
  assert.deepEqual(own.photos.map((p) => p.pending), [false, false, true]);
  assert.equal(own.photos[2].category, 'Interieur');

  await approve();
  assert.equal(row().images.length, 3);
  assert.equal(row().image_meta[row().images[2]].category, 'Interieur');
  assert.equal((await publicPage()).gallery.length, 3);
});

test('several uploads in a row build one proposal on top of each other', async () => {
  await call('POST', galleryPath, { form: photoForm() });
  await call('POST', galleryPath, { form: photoForm() });
  assert.equal(requests().length, 1);
  assert.equal(active().proposed_fields.images.length, 4);
});

test('removing an approved photo keeps the file and the public photo until Admin accepts', async () => {
  const res = await call('DELETE', galleryPath, { body: { url: img(1) } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.photos.map((p) => p.url), [img(2)]);
  assert.deepEqual(row().images, [img(1), img(2)]);
  assert.equal((await publicPage()).images[0], img(1));
  assert.deepEqual(removed(), [], 'the live page still links to this file');

  await approve();
  assert.deepEqual(row().images, [img(2)]);
  assert.deepEqual(removed(), [`${L}/1.jpg`]);
});

test('rejecting removes the photos only this proposal added, never an approved one', async () => {
  await call('POST', galleryPath, { form: photoForm() });
  await call('DELETE', galleryPath, { body: { url: img(1) } });
  const added = active().proposed_fields.images.find((u) => ![img(1), img(2)].includes(u));
  await reject();
  assert.deepEqual(row().images, [img(1), img(2)]);
  assert.equal(removed().length, 1);
  assert.ok(added.endsWith(removed()[0]));
});

test('removing a photo that was never approved deletes its file straight away', async () => {
  const up = await call('POST', galleryPath, { form: photoForm() });
  await call('DELETE', galleryPath, { body: { url: up.json.url } });
  assert.equal(removed().length, 1);
  assert.equal(active(), null, 'nothing is left to review');
});

test('replacing an approved photo keeps the old file until accepted', async () => {
  const res = await call('POST', `${galleryPath}/replace`, { form: photoForm({ url: img(2) }) });
  assert.equal(res.status, 200);
  assert.deepEqual(row().images, [img(1), img(2)]);
  assert.deepEqual(removed(), []);
  await approve();
  assert.equal(row().images.includes(img(2)), false);
  assert.deepEqual(removed(), [`${L}/2.jpg`]);
});

test('reorder and category edits are reviewed too, and work on the merchant\'s copy', async () => {
  await call('PUT', `${galleryPath}/order`, { body: { urls: [img(2), img(1)] } });
  await call('PATCH', galleryPath, { body: { url: img(2), category: 'Gerechten' } });
  assert.deepEqual(row().images, [img(1), img(2)]);
  assert.equal(row().image_meta[img(2)], undefined);
  const own = (await call('GET', galleryPath)).json;
  assert.deepEqual(own.photos.map((p) => p.url), [img(2), img(1)]);
  assert.equal(own.photos[0].category, 'Gerechten');
  assert.equal(own.photos[0].pending, false, 'an approved file is not a new photo');
  assert.equal((await publicPage()).images[0], img(1));
});

test('undoing a reorder withdraws the request', async () => {
  await call('PUT', `${galleryPath}/order`, { body: { urls: [img(2), img(1)] } });
  await call('PUT', `${galleryPath}/order`, { body: { urls: [img(1), img(2)] } });
  assert.equal(active(), null);
  assert.equal((await call('GET', galleryPath)).json.pending_review, false);
});

test('the older profile-page photo buttons go through the same review', async () => {
  const up = await call('POST', `${profilePath}/image`, { form: photoForm() });
  assert.equal(up.status, 200);
  assert.equal(up.json.images.length, 3);
  assert.deepEqual(row().images, [img(1), img(2)]);

  const cover = await call('PATCH', `${profilePath}/image/cover`, { body: { url: img(2) } });
  assert.equal(cover.json.images[0], img(2));
  assert.equal(row().images[0], img(1));

  const del = await call('DELETE', `${profilePath}/image`, { body: { url: img(1) } });
  assert.equal(del.status, 200);
  assert.deepEqual(removed(), []);
  assert.equal((await call('DELETE', `${profilePath}/image`, { body: { url: 'https://elsewhere.test/x.jpg' } })).status, 404);
  assert.equal(requests().length, 1);
});

test('photos, hours and text share one request and one Admin decision', async () => {
  await call('PUT', hoursPath, { body: { weekly_hours: WEEK } });
  await call('POST', galleryPath, { form: photoForm() });
  await call('PATCH', profilePath, { body: { description_nl: 'Nieuw' } });
  assert.equal(requests().length, 1);
  assert.ok(['weekly_hours', 'images', 'description_nl'].every((k) => k in active().proposed_fields));
  await approve();
  assert.equal(row().description_nl, 'Nieuw');
  assert.equal(row().images.length, 3);
  assert.deepEqual(row().weekly_hours.monday, WEEK.monday);
});

test('a gallery write before go-live is direct and removes its file as before', async () => {
  setStatus('draft');
  await call('DELETE', galleryPath, { body: { url: img(1) } });
  assert.deepEqual(row().images, [img(2)]);
  assert.deepEqual(removed(), [`${L}/1.jpg`]);
  assert.equal(requests().length, 0);
});
