/**
 * LocalGifts for Kids, phase 2: family + child mode (migration 273).
 *   switch (Kids on + KIDS_CHILD_PROFILES_ENABLED) and a missing migration -> 404 child_profiles_off; kids/status child_profiles;
 *   child profiles CRUD + validation (nickname, avatar, age band, birthday incl. 29 Feb, interests, max 8);
 *   child sessions (only a hash stored, 12 h, revoked on delete) and requireChildSession (missing / unknown / expired / revoked);
 *   wishes / places (only Kids-eligible, idempotent, ineligible stored items without content); drafts; Gift assignment (own instances
 *   only) and the child-safe Gift projection (no codes, tokens, amounts or emails); return intents (server-built paths, single use,
 *   expiry, another adult -> 403, resolving revokes the child session); rate limits.
 *
 * In-memory DB (voucherHarness createDb). Kids eligibility and the public catalogue projection are stubbed (their own rules are covered
 * by kids.test.js / kids.phase1.test.js).
 * Run: node --test --experimental-test-module-mocks __tests__/kids.phase2.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const abs = (rel) => path.resolve(here, rel);

function stubExports(rel, overrides = {}) {
  const src = fs.readFileSync(abs(rel), 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  const out = {};
  for (const n of names) out[n] = () => undefined;
  return { ...out, ...overrides };
}

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PARENT = U(1); const OTHER = U(2);
const LOC_KIDS = U(101); const LOC_ADULT = U(102);
const G_KIDS = U(201); const G_KIDS2 = U(202); const G_ADULT = U(203); const G_DISPLAY = U(204);

// ── stubs ───────────────────────────────────────────────────────────────────
const db = createDb();
const state = { kidsOn: true, child: new Set(), display: new Set() };

mock.module(abs('../config/supabaseAdmin.js'), { defaultExport: db.client });
mock.module(abs('../services/kids.service.js'), {
  namedExports: stubExports('../services/kids.service.js', {
    KIDS_USE: { CHILD: 'child', DISPLAY: 'display' },
    KIDS_AGE_BANDS: ['0-3', '4-6', '7-9', '10-12', '13-17'],
    getKidsSettings: async () => ({ enabled: state.kidsOn, public: true, min_gifts: 15, min_businesses: 5 }),
    kidsOpenFor: (s) => s?.enabled === true,
    getKidsStatus: async () => (state.kidsOn ? { enabled: true, region_live: true, live_area_ids: [] } : { enabled: false, region_live: false, live_area_ids: [] }),
    getKidsEligibleGiftIds: async ({ use = 'child' } = {}) => new Set(state[use]),
  }),
});
const GIFT_LOCATION = { [G_KIDS]: LOC_KIDS, [G_KIDS2]: LOC_KIDS, [G_ADULT]: LOC_ADULT, [G_DISPLAY]: LOC_ADULT };
mock.module(abs('../services/lg.public.service.js'), {
  namedExports: stubExports('../services/lg.public.service.js', {
    listPublishedGifts: async ({ onlyGiftIds = [], kidsGiftIds } = {}) => {
      const gifts = onlyGiftIds.filter((id) => !kidsGiftIds || kidsGiftIds.has(id))
        .map((id) => ({ id, title_nl: `Gift ${id.slice(-3)}`, price_cents: 1500, location: { id: GIFT_LOCATION[id], name: 'Zaak' } }));
      return { gifts, page: 1, limit: 20, total: gifts.length };
    },
    listPlaces: async ({ kidsGiftIds } = {}) => {
      const locs = [...new Set([...(kidsGiftIds ?? [])].map((id) => GIFT_LOCATION[id]).filter(Boolean))];
      return { places: locs.map((id) => ({ id, name: `Place ${id.slice(-3)}`, eligible_gift_count: 1 })), page: 1, limit: 20, total: locs.length };
    },
  }),
});

const ctl = await import('../controllers/kids.family.controller.js');
const kidsCtl = await import('../controllers/kids.controller.js');
const { requireChildProfilesOn, requireChildSession } = await import('../middleware/requireChildSession.js');
const family = await import('../services/kids.family.service.js');
const sessionSvc = await import('../services/kids.childSession.service.js');

// ── helpers ─────────────────────────────────────────────────────────────────

/** Runs a middleware chain + handler with a fake req/res, like Express would. */
async function run(chain, { body, params = {}, query = {}, headers = {}, customer = PARENT } = {}) {
  const req = { body, params, query, headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), customer: customer ? { customerId: customer } : undefined };
  const res = {
    statusCode: 200, body: undefined, headers: {}, headersSent: false,
    status(s) { this.statusCode = s; return this; },
    json(b) { this.body = b; this.headersSent = true; return this; },
    set(k, v) { this.headers[k] = v; return this; },
  };
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, (e) => { if (e) throw e; advanced = true; });
    if (!advanced || res.headersSent) break;
  }
  return res;
}
const adult = (handler, opts = {}) => run([requireChildProfilesOn, handler], opts);
const child = (handler, token, opts = {}) => run([requireChildProfilesOn, requireChildSession, handler], { ...opts, customer: null, headers: { 'X-LG-Child-Session': token, ...(opts.headers ?? {}) } });

const NEW_CHILD = { nickname: 'Mila', avatar_key: 'fox', age_band: '4-6' };
async function createChild(body = NEW_CHILD, customer = PARENT) {
  const res = await adult(ctl.createChild, { body, customer });
  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  return res.body.child;
}
async function enterChildMode(childId, customer = PARENT) {
  const res = await adult(ctl.createChildSession, { params: { id: childId }, customer });
  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  return res.body;
}
function seedInstance(id, overrides = {}) {
  db.seed('gift_instances', [{
    id, status: 'active', is_gift: true, buyer_profile_id: OTHER, recipient_profile_id: PARENT, revealed_at: null,
    expires_at: '2099-01-01T00:00:00.000Z', personal_message: 'Veel plezier!', sender_name: 'Oma Jansen', buyer_name: 'Oma Jansen',
    buyer_email: 'oma@example.com', recipient_email: 'parent@example.com', secure_token: 'a'.repeat(64), gift_code: 'LG-SECRET',
    gift_id_public: 'PUB-123', redemption_token: 'rt-secret', balance_cents: 2500, value_cents: 2500, price_paid_cents: 2500,
    gift_template_id: G_KIDS, location_id: LOC_KIDS, ...overrides,
  }]);
}

beforeEach(() => {
  db.reset();
  state.kidsOn = true;
  state.child = new Set([G_KIDS, G_KIDS2]);
  state.display = new Set([G_DISPLAY]);
  process.env.KIDS_CHILD_PROFILES_ENABLED = '1';
  db.seed('cities', [{ id: U(301), name: 'Haarlem' }]);
  db.seed('locations', [{ id: LOC_KIDS, name: 'Speeltuin', images: [], city_id: U(301) }, { id: LOC_ADULT, name: 'Wijnbar', images: [], city_id: U(301) }]);
  db.seed('gifts', [
    { id: G_KIDS, location_id: LOC_KIDS, title_nl: 'Klimmen', title_en: 'Climbing', image_url: 'https://img/klim.jpg' },
    { id: G_KIDS2, location_id: LOC_KIDS, title_nl: 'Ijsje', title_en: 'Ice cream', image_url: null },
    { id: G_ADULT, location_id: LOC_ADULT, title_nl: 'Wijnproeverij', title_en: 'Wine tasting', image_url: null },
    { id: G_DISPLAY, location_id: LOC_ADULT, title_nl: 'Bloemen', title_en: 'Flowers', image_url: null },
  ]);
});

// ── switch ──────────────────────────────────────────────────────────────────

test('switch: env flag off -> every family and child endpoint is 404 child_profiles_off, no-store', async () => {
  delete process.env.KIDS_CHILD_PROFILES_ENABLED;
  for (const h of [ctl.listChildren, ctl.createChild, ctl.getChild, ctl.resolveIntent]) {
    const res = await adult(h, { body: NEW_CHILD, params: { id: U(9) } });
    assert.equal(res.statusCode, 404); assert.deepEqual(res.body, { error: 'child_profiles_off' });
    assert.equal(res.headers['Cache-Control'], 'no-store');
  }
  const res = await child(ctl.childMe, 'x'.repeat(43));
  assert.deepEqual([res.statusCode, res.body.error], [404, 'child_profiles_off']);
  assert.equal(db.rows('lg_child_profiles').length, 0);
});

test('switch: Kids off globally -> 404 even with the env flag on', async () => {
  state.kidsOn = false;
  const res = await adult(ctl.listChildren);
  assert.deepEqual([res.statusCode, res.body.error], [404, 'child_profiles_off']);
});

test('switch: migration 273 missing -> 404 child_profiles_off, never a crash', async () => {
  db.failNext.lg_child_profiles = { select: { code: '42P01', message: 'relation "lg_child_profiles" does not exist' } };
  const res = await adult(ctl.listChildren);
  assert.deepEqual([res.statusCode, res.body.error], [404, 'child_profiles_off']);
});

test('kids/status: child_profiles true only with Kids on + env flag + table present', async () => {
  const status = async () => (await run([kidsCtl.getStatus], { customer: null })).body;
  assert.equal((await status()).child_profiles, true);
  delete process.env.KIDS_CHILD_PROFILES_ENABLED;
  assert.equal((await status()).child_profiles, false);
  process.env.KIDS_CHILD_PROFILES_ENABLED = '1';
  state.kidsOn = false;
  assert.equal((await status()).child_profiles, false);
  state.kidsOn = true;
  db.failNext.lg_child_profiles = { select: { code: 'PGRST205', message: 'schema cache' } };
  assert.equal((await status()).child_profiles, false);
  assert.equal((await status()).enabled, true);
});

// ── profiles ────────────────────────────────────────────────────────────────

test('profiles: create / list / get / update / delete', async () => {
  const c = await createChild({ ...NEW_CHILD, birthday_day: 29, birthday_month: 2, interests: ['animals', 'Create', 'animals'] });
  assert.deepEqual([c.nickname, c.avatar_key, c.age_band, c.birthday_day, c.birthday_month], ['Mila', 'fox', '4-6', 29, 2]);
  assert.deepEqual(c.interests, ['animals', 'create']);
  assert.equal(c.parent_user_id, undefined);

  const list = await adult(ctl.listChildren);
  assert.equal(list.body.children.length, 1);
  assert.deepEqual(list.body.children[0].counts, { wishes: 0, places: 0, drafts: 0, gifts: 0 });

  const upd = await adult(ctl.updateChild, { params: { id: c.id }, body: { nickname: '  Mila  Rose ', birthday_day: null, birthday_month: null } });
  assert.equal(upd.statusCode, 200);
  assert.deepEqual([upd.body.child.nickname, upd.body.child.birthday_day, upd.body.child.age_band], ['Mila Rose', null, '4-6']);

  const detail = await adult(ctl.getChild, { params: { id: c.id } });
  assert.deepEqual(Object.keys(detail.body).sort(), ['child', 'drafts', 'gifts', 'places', 'wishes']);

  const del = await adult(ctl.deleteChild, { params: { id: c.id } });
  assert.deepEqual(del.body, { ok: true });
  assert.equal((await adult(ctl.listChildren)).body.children.length, 0);
  assert.equal((await adult(ctl.getChild, { params: { id: c.id } })).statusCode, 404);
  const row = db.rows('lg_child_profiles')[0];
  assert.ok(row.deleted_at); assert.equal(row.nickname, '-'); assert.equal(row.birthday_month, null);
});

test('profiles: validation', async () => {
  const bad = async (body, code) => {
    const res = await adult(ctl.createChild, { body });
    assert.deepEqual([res.statusCode, res.body.error], [400, code], JSON.stringify(body));
  };
  await bad({ ...NEW_CHILD, nickname: '   ' }, 'invalid_nickname');
  await bad({ ...NEW_CHILD, nickname: 'x'.repeat(25) }, 'invalid_nickname');
  await bad({ ...NEW_CHILD, nickname: 42 }, 'invalid_nickname');
  await bad({ ...NEW_CHILD, avatar_key: 'shark' }, 'invalid_avatar');
  await bad({ ...NEW_CHILD, age_band: '18+' }, 'invalid_age_band');
  await bad({ ...NEW_CHILD, birthday_day: 30, birthday_month: 2 }, 'invalid_birthday');
  await bad({ ...NEW_CHILD, birthday_day: 31, birthday_month: 4 }, 'invalid_birthday');
  await bad({ ...NEW_CHILD, birthday_day: 5 }, 'invalid_birthday');
  await bad({ ...NEW_CHILD, birthday_day: 1, birthday_month: 13 }, 'invalid_birthday');
  await bad({ ...NEW_CHILD, interests: 'animals' }, 'invalid_interests');
  await bad({ ...NEW_CHILD, interests: ['ik woon op de Dorpsstraat 1'] }, 'invalid_interests');
  assert.equal(db.rows('lg_child_profiles').length, 0);
  assert.equal((await createChild({ ...NEW_CHILD, nickname: 'x'.repeat(24), birthday_day: 31, birthday_month: 12 })).birthday_day, 31);
  const patch = await adult(ctl.updateChild, { params: { id: db.rows('lg_child_profiles')[0].id }, body: { age_band: 'teen' } });
  assert.deepEqual([patch.statusCode, patch.body.error], [400, 'invalid_age_band']);
});

test('profiles: 29 Feb is shown on 28 Feb in a non-leap year', () => {
  assert.deepEqual(family.birthdayForYear(29, 2, 2027), { day: 28, month: 2 });
  assert.deepEqual(family.birthdayForYear(29, 2, 2028), { day: 29, month: 2 });
  assert.deepEqual(family.birthdayForYear(29, 2, 2100), { day: 28, month: 2 });
});

test('profiles: max 8 active per adult (a deleted one frees a slot); limits are per adult', async () => {
  const ids = [];
  for (let i = 0; i < 8; i += 1) ids.push((await createChild({ ...NEW_CHILD, nickname: `K${i}` })).id);
  const ninth = await adult(ctl.createChild, { body: NEW_CHILD });
  assert.deepEqual([ninth.statusCode, ninth.body.error], [409, 'limit_reached']);
  await createChild(NEW_CHILD, OTHER);
  await adult(ctl.deleteChild, { params: { id: ids[0] } });
  await createChild(NEW_CHILD);
});

test('profiles: another adult gets 403 not_your_child; unknown id 404', async () => {
  const c = await createChild();
  for (const h of [ctl.getChild, ctl.updateChild, ctl.deleteChild, ctl.createChildSession, ctl.assignGift]) {
    const res = await adult(h, { params: { id: c.id }, body: { nickname: 'X', instance_id: U(9) }, customer: OTHER });
    assert.deepEqual([res.statusCode, res.body.error], [403, 'not_your_child']);
  }
  assert.equal((await adult(ctl.getChild, { params: { id: U(999) } })).statusCode, 404);
  assert.equal((await adult(ctl.getChild, { params: { id: 'not-a-uuid' } })).statusCode, 404);
  assert.equal(db.rows('lg_child_profiles')[0].deleted_at, undefined);
});

// ── child sessions ──────────────────────────────────────────────────────────

test('child session: token returned once, only its SHA-256 hash stored, 12 h expiry, child summary', async () => {
  const c = await createChild();
  const before = Date.now();
  const s = await enterChildMode(c.id);
  assert.match(s.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(s.child, { id: c.id, nickname: 'Mila', avatar_key: 'fox', age_band: '4-6' });
  const row = db.rows('lg_child_sessions')[0];
  assert.equal(row.token_hash, createHash('sha256').update(s.token).digest('hex'));
  assert.ok(!JSON.stringify(row).includes(s.token));
  const ttl = new Date(s.expires_at).getTime() - before;
  assert.ok(ttl > 12 * 3600e3 - 5000 && ttl <= 12 * 3600e3 + 5000);

  const me = await child(ctl.childMe, s.token);
  assert.equal(me.statusCode, 200);
  assert.deepEqual(me.body.child, { id: c.id, nickname: 'Mila', avatar_key: 'fox', age_band: '4-6', birthday_day: null, birthday_month: null });
  assert.equal(me.headers['Cache-Control'], 'no-store');
});

test('requireChildSession: missing / unknown / malformed / expired / revoked / deleted child', async () => {
  const c = await createChild();
  const s = await enterChildMode(c.id);
  const status = async (token) => { const r = await child(ctl.childMe, token); return [r.statusCode, r.body.error]; };
  assert.deepEqual(await status(undefined), [401, 'child_session_invalid']);
  assert.deepEqual(await status('nonsense'), [401, 'child_session_invalid']);
  assert.deepEqual(await status('A'.repeat(43)), [401, 'child_session_invalid']);
  // an adult bearer is not a child credential
  const bearer = await run([requireChildProfilesOn, requireChildSession, ctl.childMe], { headers: { authorization: 'Bearer adult-token' } });
  assert.deepEqual([bearer.statusCode, bearer.body.error], [401, 'child_session_invalid']);

  db.rows('lg_child_sessions')[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.deepEqual(await status(s.token), [401, 'child_session_expired']);
  db.rows('lg_child_sessions')[0].expires_at = new Date(Date.now() + 3600e3).toISOString();
  assert.equal((await child(ctl.childMe, s.token)).statusCode, 200);

  const end = await child(ctl.childEndSession, s.token);
  assert.deepEqual(end.body, { ok: true });
  assert.deepEqual(await status(s.token), [401, 'child_session_invalid']);

  const s2 = await enterChildMode(c.id);
  await adult(ctl.deleteChild, { params: { id: c.id } });
  assert.ok(db.rows('lg_child_sessions').every((r) => r.revoked_at));
  assert.deepEqual(await status(s2.token), [401, 'child_session_invalid']);
});

test('rate limit: 10 child sessions per adult per hour', async () => {
  const c = await createChild();
  for (let i = 0; i < 10; i += 1) await enterChildMode(c.id);
  const res = await adult(ctl.createChildSession, { params: { id: c.id } });
  assert.deepEqual([res.statusCode, res.body.error], [429, 'rate_limited']);
  for (const r of db.rows('lg_child_sessions')) r.created_at = new Date(Date.now() - 2 * 3600e3).toISOString();
  await enterChildMode(c.id);
});

// ── wishes / places / drafts ────────────────────────────────────────────────

test('wishes: only Kids-eligible Gifts, idempotent add / remove, cards with available', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  const add = (gift_id) => child(ctl.childAddWish, token, { body: { gift_id } });
  assert.deepEqual((await add(G_KIDS)).body, { ok: true });
  assert.deepEqual((await add(G_KIDS)).body, { ok: true });
  assert.equal(db.rows('lg_child_wishes').length, 1);
  for (const g of [G_ADULT, G_DISPLAY, 'nope']) {
    const r = await add(g);
    assert.deepEqual([r.statusCode, r.body.error], [400, 'invalid_gift']);
  }
  const list = await child(ctl.childWishes, token);
  assert.deepEqual(list.body.items.map((i) => [i.id, i.available]), [[G_KIDS, true]]);
  assert.equal(list.body.items[0].title_nl, 'Gift 201');
  assert.deepEqual((await child(ctl.childRemoveWish, token, { params: { giftId: G_KIDS } })).body, { ok: true });
  assert.deepEqual((await child(ctl.childRemoveWish, token, { params: { giftId: G_KIDS } })).body, { ok: true });
  assert.equal(db.rows('lg_child_wishes').length, 0);
});

test('wishes: a stored wish that stopped being eligible comes back available:false without content', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  await child(ctl.childAddWish, token, { body: { gift_id: G_KIDS } });
  await child(ctl.childAddWish, token, { body: { gift_id: G_KIDS2 } });
  state.child.delete(G_KIDS);
  const items = (await child(ctl.childWishes, token)).body.items;
  const gone = items.find((i) => i.id === G_KIDS);
  assert.deepEqual(gone, { id: G_KIDS, title: null, available: false });
  assert.equal(items.find((i) => i.id === G_KIDS2).available, true);
  // the adult can still clean it up
  const del = await adult(ctl.removeChildWish, { params: { id: c.id, giftId: G_KIDS } });
  assert.deepEqual(del.body, { ok: true });
  assert.equal(db.rows('lg_child_wishes').length, 1);
});

test('places: only locations with a Kids-eligible Gift, idempotent; ineligible stored place has no content', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  assert.deepEqual((await child(ctl.childAddPlace, token, { body: { location_id: LOC_KIDS } })).body, { ok: true });
  assert.deepEqual((await child(ctl.childAddPlace, token, { body: { location_id: LOC_KIDS } })).body, { ok: true });
  const bad = await child(ctl.childAddPlace, token, { body: { location_id: LOC_ADULT } });
  assert.deepEqual([bad.statusCode, bad.body.error], [400, 'invalid_location']);
  let items = (await child(ctl.childPlaces, token)).body.items;
  assert.deepEqual(items.map((p) => [p.id, p.available, p.name]), [[LOC_KIDS, true, 'Place 101']]);
  state.child = new Set();
  items = (await child(ctl.childPlaces, token)).body.items;
  assert.deepEqual(items, [{ id: LOC_KIDS, name: null, available: false }]);
  await child(ctl.childRemovePlace, token, { params: { locationId: LOC_KIDS } });
  assert.equal(db.rows('lg_child_places').length, 0);
});

test('drafts: create / list / patch / delete, validation, max 30, adult can delete', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  const created = await child(ctl.childCreateDraft, token, { body: { kind: 'surprise', gift_id: G_DISPLAY, amount_cents: 2500, recipient_key: 'oma', occasion_key: 'verjaardag', card_text: 'Hoi oma!' } });
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  const d = created.body.draft;
  assert.deepEqual([d.kind, d.status, d.gift.id, d.gift.available, d.card_text], ['surprise', 'draft', G_DISPLAY, true, 'Hoi oma!']);
  const bad = async (body, code) => { const r = await child(ctl.childCreateDraft, token, { body }); assert.deepEqual([r.statusCode, r.body.error], [400, code]); };
  await bad({ kind: 'card', gift_id: G_KIDS }, 'invalid_kind');
  await bad({ kind: 'surprise', gift_id: G_ADULT }, 'invalid_gift');
  await bad({ kind: 'surprise', gift_id: G_KIDS, card_text: 'x'.repeat(301) }, 'invalid_card_text');
  await bad({ kind: 'surprise', gift_id: G_KIDS, amount_cents: 12.5 }, 'invalid_amount');
  await bad({ kind: 'surprise', gift_id: G_KIDS, recipient_key: 'Oma <script>' }, 'invalid_recipient');

  const patched = await child(ctl.childUpdateDraft, token, { params: { id: d.id }, body: { card_text: 'Lieve oma', status: 'handed_to_adult' } });
  assert.deepEqual([patched.body.draft.card_text, patched.body.draft.status], ['Lieve oma', 'draft']);
  assert.equal((await child(ctl.childDrafts, token)).body.items.length, 1);
  assert.equal((await child(ctl.childUpdateDraft, token, { params: { id: U(999) }, body: {} })).statusCode, 404);

  for (let i = 1; i < 30; i += 1) await child(ctl.childCreateDraft, token, { body: { kind: 'surprise', gift_id: G_KIDS } });
  const over = await child(ctl.childCreateDraft, token, { body: { kind: 'surprise', gift_id: G_KIDS } });
  assert.deepEqual([over.statusCode, over.body.error], [409, 'limit_reached']);

  assert.deepEqual((await child(ctl.childDeleteDraft, token, { params: { id: d.id } })).body, { ok: true });
  const other = db.rows('lg_child_drafts')[0].id;
  assert.deepEqual((await adult(ctl.removeChildDraft, { params: { id: c.id, draftId: other } })).body, { ok: true });
  assert.equal(db.rows('lg_child_drafts').length, 28);
});

test('child data is scoped to the session child', async () => {
  const a = await createChild({ ...NEW_CHILD, nickname: 'A' });
  const b = await createChild({ ...NEW_CHILD, nickname: 'B' });
  const ta = (await enterChildMode(a.id)).token;
  const tb = (await enterChildMode(b.id)).token;
  await child(ctl.childAddWish, ta, { body: { gift_id: G_KIDS } });
  const d = (await child(ctl.childCreateDraft, ta, { body: { kind: 'surprise', gift_id: G_KIDS } })).body.draft;
  assert.equal((await child(ctl.childWishes, tb)).body.items.length, 0);
  assert.equal((await child(ctl.childUpdateDraft, tb, { params: { id: d.id }, body: { card_text: 'x' } })).statusCode, 404);
  await child(ctl.childDeleteDraft, tb, { params: { id: d.id } });
  assert.equal(db.rows('lg_child_drafts').length, 1);
});

// ── Gift assignment + child-safe projection ─────────────────────────────────

const FORBIDDEN_KEYS = /secure_token|qr|code|receipt|balance|amount|value_cents|price|email|redemption|token|download|gift_id_public|buyer_profile|recipient_profile/i;
function assertChildSafe(obj) {
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) { assert.ok(!FORBIDDEN_KEYS.test(k), `forbidden key ${k}`); walk(v); }
  };
  walk(obj);
  const s = JSON.stringify(obj);
  for (const secret of ['LG-SECRET', 'PUB-123', 'rt-secret', 'a'.repeat(64), '@example.com']) assert.ok(!s.includes(secret), `leaked ${secret}`);
}

test('assignment: only the adult\'s own instance; idempotent; explicit reassignment; unassign', async () => {
  const c = await createChild();
  const c2 = await createChild({ ...NEW_CHILD, nickname: 'Broer' });
  seedInstance(U(501)); // received by PARENT
  seedInstance(U(502), { is_gift: false, buyer_profile_id: PARENT, recipient_profile_id: null }); // self-bought
  seedInstance(U(503), { is_gift: true, buyer_profile_id: PARENT, recipient_profile_id: OTHER }); // PARENT sent it: not theirs to assign
  seedInstance(U(504), { recipient_profile_id: OTHER }); // someone else's
  const assign = (id, childId = c.id, customer = PARENT) => adult(ctl.assignGift, { params: { id: childId }, body: { instance_id: id }, customer });
  assert.deepEqual((await assign(U(501))).body, { ok: true });
  assert.deepEqual((await assign(U(501))).body, { ok: true });
  assert.deepEqual((await assign(U(502))).body, { ok: true });
  for (const id of [U(503), U(504), U(999)]) assert.deepEqual([(await assign(id)).statusCode, (await assign(id)).body.error], [404, 'not_found']);
  assert.deepEqual([(await assign('x')).statusCode, (await assign('x')).body.error], [400, 'invalid_instance']);
  const moved = await assign(U(501), c2.id);
  assert.deepEqual([moved.statusCode, moved.body.error], [409, 'already_assigned']);
  assert.equal(db.rows('lg_child_gift_assignments').length, 2);
  await adult(ctl.unassignGift, { params: { id: c.id, instanceId: U(501) } });
  assert.deepEqual((await assign(U(501), c2.id)).body, { ok: true });
  // assignment never touches the Gift itself
  const inst = db.rows('gift_instances').find((r) => r.id === U(501));
  assert.deepEqual([inst.status, inst.balance_cents, inst.recipient_profile_id], ['active', 2500, PARENT]);
});

test('child Gifts: allow-listed projection only, no codes / tokens / amounts / emails; statuses', async () => {
  const c = await createChild();
  seedInstance(U(501));                                                     // received, not opened -> unopened
  seedInstance(U(502), { revealed_at: '2026-12-01T00:00:00Z' });            // received, opened -> available
  seedInstance(U(503), { status: 'redeemed', revealed_at: '2026-12-01' });  // used
  seedInstance(U(504), { status: 'expired' });                              // expired
  seedInstance(U(505), { status: 'refunded' });                             // never shown to a child
  seedInstance(U(506), { is_gift: false, buyer_profile_id: PARENT, recipient_profile_id: null, personal_message: 'own note' }); // self-bought
  for (const n of [501, 502, 503, 504, 505, 506]) await adult(ctl.assignGift, { params: { id: c.id }, body: { instance_id: U(n) } });
  const { token } = await enterChildMode(c.id);
  const list = await child(ctl.childGifts, token);
  assert.equal(list.statusCode, 200);
  assertChildSafe(list.body);
  const by = Object.fromEntries(list.body.items.map((g) => [g.instance_id, g]));
  assert.equal(by[U(505)], undefined);
  assert.deepEqual([by[U(501)].status, by[U(502)].status, by[U(503)].status, by[U(504)].status, by[U(506)].status], ['unopened', 'available', 'used', 'expired', 'available']);
  assert.deepEqual(Object.keys(by[U(501)]).sort(), ['business_name', 'card_message', 'city', 'expires_at', 'image_url', 'instance_id', 'sender_first_name', 'status', 'title']);
  assert.deepEqual([by[U(501)].title, by[U(501)].business_name, by[U(501)].city, by[U(501)].sender_first_name, by[U(501)].card_message], ['Klimmen', 'Speeltuin', 'Haarlem', 'Oma', 'Veel plezier!']);
  assert.deepEqual([by[U(506)].sender_first_name, by[U(506)].card_message], [null, null]);
  assert.equal((await child(ctl.childGifts, token, { query: { lang: 'en' } })).body.items.find((g) => g.instance_id === U(501)).title, 'Climbing');

  const one = await child(ctl.childGift, token, { params: { instanceId: U(502) } });
  assert.equal(one.statusCode, 200); assertChildSafe(one.body);
  assert.equal((await child(ctl.childGift, token, { params: { instanceId: U(505) } })).statusCode, 404);
  assert.equal((await child(ctl.childGift, token, { params: { instanceId: U(777) } })).statusCode, 404);

  // the family detail view uses the same projection
  const detail = await adult(ctl.getChild, { params: { id: c.id } });
  assertChildSafe(detail.body.gifts);
  assert.equal((await adult(ctl.listChildren)).body.children[0].counts.gifts, 5);
});

test('child Gifts: a Gift assigned to a sibling is not visible', async () => {
  const a = await createChild({ ...NEW_CHILD, nickname: 'A' });
  const b = await createChild({ ...NEW_CHILD, nickname: 'B' });
  seedInstance(U(501));
  await adult(ctl.assignGift, { params: { id: a.id }, body: { instance_id: U(501) } });
  const tb = (await enterChildMode(b.id)).token;
  assert.equal((await child(ctl.childGifts, tb)).body.items.length, 0);
  assert.equal((await child(ctl.childGift, tb, { params: { instanceId: U(501) } })).statusCode, 404);
});

// ── intents ─────────────────────────────────────────────────────────────────

async function intent(token, body) {
  const r = await child(ctl.childIntent, token, { body });
  return r;
}
const resolve = (id, customer = PARENT) => adult(ctl.resolveIntent, { params: { id }, customer });

test('intents: server-built path per action; resolving revokes the child session; single use', async () => {
  const c = await createChild();
  seedInstance(U(501));
  await adult(ctl.assignGift, { params: { id: c.id }, body: { instance_id: U(501) } });
  const expectPath = async (body, path) => {
    const { token } = await enterChildMode(c.id);
    const r = await intent(token, body);
    assert.equal(r.statusCode, 201, JSON.stringify(r.body));
    assert.ok(r.body.intent_id && r.body.expires_at);
    const out = await resolve(r.body.intent_id);
    assert.deepEqual(out.body, { path }, JSON.stringify(body));
    assert.equal((await child(ctl.childMe, token)).statusCode, 401, 'child session revoked');
    const again = await resolve(r.body.intent_id);
    assert.deepEqual([again.statusCode, again.body.error], [409, 'intent_used']);
  };
  await expectPath({ action: 'exit' }, '/profile/family');
  await expectPath({ action: 'switch_profile' }, '/profile/family');
  await expectPath({ action: 'external_link', object_id: U(1) }, '/profile/family');
  await expectPath({ action: 'manage_wishes' }, `/profile/family/${c.id}`);
  await expectPath({ action: 'use_gift', object_id: U(501) }, `/my-gifts/${U(501)}`);

  const { token } = await enterChildMode(c.id);
  const draft = (await child(ctl.childCreateDraft, token, { body: { kind: 'surprise', gift_id: G_KIDS } })).body.draft;
  await expectPath({ action: 'checkout_draft', object_id: draft.id }, `/gift/${G_KIDS}`);
  assert.equal(db.rows('lg_child_drafts')[0].status, 'handed_to_adult');
  // a client-supplied url is ignored entirely
  const t2 = (await enterChildMode(c.id)).token;
  const r = await intent(t2, { action: 'exit', path: 'https://evil.example', redirect: '//evil' });
  assert.deepEqual((await resolve(r.body.intent_id)).body, { path: '/profile/family' });
});

test('intents: validation of action and object', async () => {
  const c = await createChild();
  const other = await createChild({ ...NEW_CHILD, nickname: 'Zus' });
  seedInstance(U(501));
  await adult(ctl.assignGift, { params: { id: other.id }, body: { instance_id: U(501) } });
  const { token } = await enterChildMode(c.id);
  const status = async (body) => { const r = await intent(token, body); return [r.statusCode, r.body.error]; };
  assert.deepEqual(await status({ action: 'buy_now' }), [400, 'invalid_action']);
  assert.deepEqual(await status({ action: 'checkout_draft' }), [400, 'invalid_object']);
  assert.deepEqual(await status({ action: 'checkout_draft', object_id: U(999) }), [404, 'not_found']);
  assert.deepEqual(await status({ action: 'use_gift', object_id: U(501) }), [404, 'not_found']); // the sibling's Gift
  assert.equal(db.rows('lg_child_intents').length, 0);
});

test('intents: expiry and another adult (403 not_your_child)', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  const r = await intent(token, { action: 'exit' });
  const foreign = await resolve(r.body.intent_id, OTHER);
  assert.deepEqual([foreign.statusCode, foreign.body.error], [403, 'not_your_child']);
  assert.equal(db.rows('lg_child_intents')[0].used_at, undefined);
  assert.equal((await child(ctl.childMe, token)).statusCode, 200, 'a foreign attempt does not revoke');
  db.rows('lg_child_intents')[0].expires_at = new Date(Date.now() - 1000).toISOString();
  const expired = await resolve(r.body.intent_id);
  assert.deepEqual([expired.statusCode, expired.body.error], [410, 'intent_expired']);
  assert.deepEqual([(await resolve(U(999))).statusCode, (await resolve('x')).statusCode], [404, 404]);
  const ttl = new Date(r.body.expires_at).getTime() - Date.now();
  assert.ok(ttl <= 15 * 60e3 && ttl > 0);
});

test('rate limit: 30 intents per child session per hour', async () => {
  const c = await createChild();
  const { token } = await enterChildMode(c.id);
  for (let i = 0; i < 30; i += 1) assert.equal((await intent(token, { action: 'exit' })).statusCode, 201);
  const r = await intent(token, { action: 'exit' });
  assert.deepEqual([r.statusCode, r.body.error], [429, 'rate_limited']);
});

test('delete child: wishes, places, drafts, intents and assignments removed; the Gift stays with the adult', async () => {
  const c = await createChild();
  seedInstance(U(501));
  await adult(ctl.assignGift, { params: { id: c.id }, body: { instance_id: U(501) } });
  const { token } = await enterChildMode(c.id);
  await child(ctl.childAddWish, token, { body: { gift_id: G_KIDS } });
  await child(ctl.childAddPlace, token, { body: { location_id: LOC_KIDS } });
  await child(ctl.childCreateDraft, token, { body: { kind: 'surprise', gift_id: G_KIDS } });
  await intent(token, { action: 'exit' });
  await adult(ctl.deleteChild, { params: { id: c.id } });
  for (const t of ['lg_child_wishes', 'lg_child_places', 'lg_child_drafts', 'lg_child_intents', 'lg_child_gift_assignments']) assert.equal(db.rows(t).length, 0, t);
  assert.equal(db.rows('gift_instances').find((r) => r.id === U(501)).recipient_profile_id, PARENT);
});

test('pure helpers: projection refuses a Gift the adult does not own', () => {
  assert.equal(family.projectAssignedGift({ id: U(1), status: 'active', is_gift: true, recipient_profile_id: OTHER }, PARENT), null);
  assert.equal(sessionSvc.adultOwnsInstance({ is_gift: true, buyer_profile_id: PARENT, recipient_profile_id: OTHER }, PARENT), false);
  assert.equal(sessionSvc.adultOwnsInstance({ is_gift: false, buyer_profile_id: PARENT }, PARENT), true);
});
