/**
 * A3 - tenant isolation, read-only and data-allowlist checks for the private Store Page preview. Mounts the REAL routers, middleware and
 * supabase client, pointed at a fake Supabase on localhost, so nothing here can reach a real database. The fake deliberately ignores
 * `select` and returns whole rows (sensitive columns included), so these tests prove the service's own allowlist, not the query.
 *
 * Run: env -i PATH="$PATH" node --test __tests__/business.storePreview.test.js   (env -i keeps real credentials out of the process)
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const LOC_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LOC_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GIFT_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SECRET = 'SENSITIVE-MUST-NOT-LEAK';

const users = {
  'token-a': { id: 'user-a', email: 'a@test.invalid' },
  'token-b': { id: 'user-b', email: 'b@test.invalid' },
  'token-member': { id: 'user-member', email: 'm@test.invalid' },
  'token-customer': { id: 'user-customer', email: 'c@test.invalid' },
};

const db = {
  partners: [
    { id: A, profile_id: 'user-a', onboarding_status: 'draft', onboarding_gift_id: null, changes_requested_note: SECRET, reviewed_by: SECRET, locale: 'nl' },
    { id: B, profile_id: 'user-b', onboarding_status: 'draft', onboarding_gift_id: null, changes_requested_note: null, locale: 'nl' },
  ],
  profile_roles: [
    { profile_id: 'user-a', role: 'partner' },
    { profile_id: 'user-b', role: 'partner' },
    { profile_id: 'user-member', role: 'partner' },
  ],
  partner_members: [{ id: 'm1', partner_id: A, profile_id: 'user-member', status: 'active', base_role: 'manager', permission_templates: [], refund_permission: false }],
  partner_onboarding_reviews: [],
  partner_payout_details: [{ partner_id: A, account_holder_name: SECRET, iban: SECRET, bank_name: SECRET, verification_status: 'pending' }],
  locations: [
    { id: LOC_A, partner_id: A, active: false, name: 'Business A', category: null, description_nl: 'Omschrijving', description_en: 'Description', address: 'Straat 1, Haarlem', images: ['https://img.test/a.jpg'], website: null, coordinates: null, contact: { phone: '0612345678', owner_private_note: SECRET }, opening_hours: null, features: [], suitable_for: [], kvk_number: SECRET, city: { name: 'Haarlem', internal: SECRET }, give_admin_notes: SECRET },
    { id: LOC_B, partner_id: B, active: false, name: 'Business B', description_nl: 'x', description_en: 'x', address: 'Straat 2', images: [], kvk_number: '12345678', contact: null, city: null },
  ],
  gifts: [{ id: GIFT_A, location_id: LOC_A, type: 'offer', status: 'draft', title_nl: 'Diner voor 2', title_en: 'Dinner for 2', price_cents: 7900, value_cents: null, is_flexible_value: false, flexible_markup_cents: null, image_url: 'https://img.test/gift.png', validity_days: 730, quantity_sold: 0, availability_state: 'live', location: { active: false }, internal_note: SECRET }],
  admin_users: [{ id: 'admin-1', disabled_at: null }],
};

const writes = [];

function matches(row, key, raw) {
  if (raw.startsWith('eq.')) return String(row[key]) === raw.slice(3);
  if (raw.startsWith('in.(')) return raw.slice(4, -1).split(',').map((v) => v.replace(/"/g, '')).includes(String(row[key]));
  return true; // order/limit-style params and or=/not. are irrelevant to these tests
}

const stub = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://stub');
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url.pathname === '/auth/v1/user') {
    const user = users[(req.headers.authorization ?? '').replace('Bearer ', '')];
    return user ? send(200, { ...user, aud: 'authenticated' }) : send(401, { message: 'invalid token' });
  }
  const table = url.pathname.replace('/rest/v1/', '');
  if (req.method !== 'GET' && req.method !== 'HEAD') { writes.push(`${req.method} ${table}`); return send(201, []); }
  let rows = db[table] ?? [];
  for (const [key, raw] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'or'].includes(key)) continue;
    rows = rows.filter((row) => matches(row, key, raw));
  }
  return (req.headers.accept ?? '').includes('vnd.pgrst.object') ? send(rows.length ? 200 : 406, rows[0] ?? {}) : send(200, rows);
});

let server;
let base;
let jwt;

before(async () => {
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${stub.address().port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
  process.env.SUPABASE_ANON_KEY = 'stub';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
  process.env.JWT_SECRET = 'stub-secret';
  process.env.MOLLIE_API_ACCESS_TOKEN = 'access_stub';
  process.env.MOLLIE_PROFILE_ID = 'pfl_stub';
  assert.match(process.env.SUPABASE_URL, /^http:\/\/127\.0\.0\.1/);

  const [{ default: express }, { default: cookieParser }, { default: businessRouter }, { default: adminRouter }, { default: lgRouter }, jsonwebtoken] = await Promise.all([
    import('express'), import('cookie-parser'), import('../routes/business.js'), import('../routes/admin.js'), import('../routes/lg.js'), import('jsonwebtoken'),
  ]);
  jwt = jsonwebtoken.default;
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/business', businessRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/lg', lgRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => { server?.close(); stub.close(); server?.closeAllConnections?.(); stub.closeAllConnections?.(); });

const call = (path, { token, method = 'GET', body } = {}) => fetch(`${base}${path}`, {
  method,
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const PREVIEW = '/api/business/onboarding/store-preview';
const adminPath = (id) => `/api/admin/onboarding/reviews/${id}/store-preview`;
const setPartner = (id, patch) => Object.assign(db.partners.find((p) => p.id === id), patch);
const adminToken = () => jwt.sign({ sub: 'admin-1', role: 'admin' }, 'stub-secret');

test('owner gets only allowlisted data, private and uncached', async () => {
  const res = await call(PREVIEW, { token: 'token-a' });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  const text = await res.text();
  assert.ok(!text.includes(SECRET), 'a sensitive column leaked');
  const body = JSON.parse(text);
  assert.deepEqual(Object.keys(body).sort(), ['business', 'gifts', 'onboarding_status']);
  assert.equal(body.onboarding_status, 'draft');
  assert.equal(body.business.name, 'Business A');
  assert.deepEqual(body.gifts.map((g) => g.id), [GIFT_A]);
  assert.equal(body.gifts[0].price_cents, 7900);
});

test('business B cannot reach A: no id is accepted, and B has no saved Gift of its own', async () => {
  for (const qs of ['', `?partner_id=${A}`, `?partnerId=${A}`, `?location_id=${LOC_A}`, `?gift_id=${GIFT_A}`]) {
    const res = await call(`${PREVIEW}${qs}`, { token: 'token-b' });
    assert.equal(res.status, 409, qs);
    const text = await res.text();
    assert.ok(!text.includes('Business A') && !text.includes(GIFT_A) && !text.includes('Diner'), qs);
  }
  assert.equal((await call(`/api/business/onboarding/store-preview/${A}`, { token: 'token-b' })).status, 404);
  assert.equal((await call(adminPath(A), { token: 'token-b' })).status, 401);
});

test('logged out, bad token, customer and team member are refused', async () => {
  assert.equal((await call(PREVIEW)).status, 401);
  assert.equal((await call(PREVIEW, { token: 'forged' })).status, 401);
  assert.equal((await call(PREVIEW, { token: 'token-customer' })).status, 403);
  const member = await call(PREVIEW, { token: 'token-member' });
  assert.equal(member.status, 403);
  assert.ok(!(await member.text()).includes('Business A'));
});

test('write attempts are refused and nothing was written', async () => {
  const before = writes.length;
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal((await call(PREVIEW, { token: 'token-a', method, body: { name: 'x' } })).status, 405, method);
    assert.equal((await call(PREVIEW, { method, body: { name: 'x' } })).status, 401, method);
    assert.equal((await call(adminPath(A), { token: adminToken(), method, body: { name: 'x' } })).status, 404, method);
  }
  await call(PREVIEW, { token: 'token-a' });
  await call(adminPath(A), { token: adminToken() });
  assert.deepEqual(writes.slice(before), []);
  assert.equal(db.partners[0].onboarding_status, 'draft');
  assert.equal(db.gifts[0].status, 'draft');
});

test('a saved draft Gift cannot be bought, and the unpublished business is not public', async () => {
  const before = writes.length;
  const intent = await call('/api/lg/checkout/intent', { method: 'POST', body: { gift_id: GIFT_A, buyer_email: 'x@test.invalid', mode: 'self', delivery_mode: 'now' } });
  assert.equal(intent.status, 404, await intent.clone().text());
  assert.deepEqual(await intent.json(), { error: 'This gift is no longer available' });
  assert.equal((await call(`/api/lg/locations/${LOC_A}`)).status, 404);
  assert.equal((await call(`/api/lg/gifts/${GIFT_A}`)).status, 404);
  assert.deepEqual(writes.slice(before), []);
});

test('Admin may view any business; every other caller is refused', async () => {
  const ok = await call(adminPath(A), { token: adminToken() });
  assert.equal(ok.status, 200);
  const text = await ok.text();
  assert.ok(!text.includes(SECRET));
  assert.equal(JSON.parse(text).business.name, 'Business A');
  assert.equal((await call(adminPath(A))).status, 401);
  assert.equal((await call(adminPath(A), { token: 'token-a' })).status, 401);
  assert.equal((await call(adminPath(A), { token: jwt.sign({ sub: 'x', role: 'customer' }, 'stub-secret') })).status, 403);
  assert.equal((await call(adminPath('not-a-uuid'), { token: adminToken() })).status, 404);
  assert.equal((await call(adminPath('99999999-9999-4999-8999-999999999999'), { token: adminToken() })).status, 404);
  assert.equal((await call(adminPath(B), { token: adminToken() })).status, 409);
});

test('every stored status comes back unchanged, and a submitted Gift scopes the preview to that Gift', async () => {
  for (const status of ['draft', 'in_review', 'changes_required', 'rejected', 'approved_awaiting_payment', 'paid_awaiting_activation']) {
    setPartner(A, { onboarding_status: status, onboarding_gift_id: GIFT_A });
    const body = await (await call(PREVIEW, { token: 'token-a' })).json();
    assert.equal(body.onboarding_status, status);
    assert.deepEqual(body.gifts.map((g) => g.id), [GIFT_A]);
  }
  // onboarding_gift_id pointing at a Gift this business does not hold must return nothing, not someone else's row.
  setPartner(A, { onboarding_gift_id: '99999999-9999-4999-8999-999999999999' });
  assert.equal((await call(PREVIEW, { token: 'token-a' })).status, 409);
  setPartner(A, { onboarding_status: 'draft', onboarding_gift_id: null });
});

test('LIVE returns the public path only, no preview payload', async () => {
  setPartner(A, { onboarding_status: 'live', onboarding_gift_id: GIFT_A });
  const body = await (await call(PREVIEW, { token: 'token-a' })).json();
  assert.deepEqual(body, { onboarding_status: 'live', public_path: `/place/${LOC_A}` });
  setPartner(A, { onboarding_status: 'draft', onboarding_gift_id: null });
});

test('/me unlocks the CTA only for the owner of a business with a saved Gift, and never at LIVE', async () => {
  assert.equal((await (await call('/api/business/me', { token: 'token-a' })).json()).store_preview_available, true);
  assert.equal((await (await call('/api/business/me', { token: 'token-b' })).json()).store_preview_available, false);
  assert.equal((await (await call('/api/business/me', { token: 'token-member' })).json()).store_preview_available, false);
  setPartner(A, { onboarding_status: 'live', onboarding_gift_id: GIFT_A });
  assert.equal((await (await call('/api/business/me', { token: 'token-a' })).json()).store_preview_available, false);
  setPartner(A, { onboarding_status: 'draft', onboarding_gift_id: null });
});
