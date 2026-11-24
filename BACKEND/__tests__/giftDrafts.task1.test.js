/**
 * Task 1 (18 Nov 2026) Gift Maker drafts, at the API boundary: "Concept opslaan" may store an unfinished Gift, never publishes it, keeps
 * formats checked, only ever applies to a draft, and stays scoped to the business's own location.
 * The service layer is replaced by a recorder; the database rule (migration 230) is covered by scripts/verify-gift-drafts-migration.mjs.
 * Run: node --test --experimental-test-module-mocks __tests__/giftDrafts.task1.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const calls = [];
const store = { gifts: new Map(), ownedLocation: 'loc-own' };
let nextId = 1;

mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => ({}) } });
mock.module(path.resolve(here, '../services/business.lg.service.js'), {
  namedExports: {
    assertOwnedLocation: async (locationId) => (locationId === store.ownedLocation ? { id: locationId } : null),
    createGift: async (locationId, body) => {
      calls.push({ op: 'create', locationId, body });
      const gift = { id: `g${nextId++}`, location_id: locationId, status: 'draft', ...body };
      store.gifts.set(gift.id, gift);
      return gift;
    },
    updateGift: async (giftId, locationId, body) => {
      calls.push({ op: 'update', giftId, body });
      const gift = { ...store.gifts.get(giftId), ...body };
      store.gifts.set(giftId, gift);
      return gift;
    },
    getGiftByIdAndLocation: async (giftId, locationId) => {
      const g = store.gifts.get(giftId);
      return g && g.location_id === locationId ? g : null;
    },
    setGiftStatus: async () => { calls.push({ op: 'publish' }); return {}; },
    listGifts: async () => [], getLatestReviewRequestsForGifts: async () => ({}), getLatestGiftReviewRequest: async () => null,
    getGiftStats: async () => ({}), getGiftCategoryOptions: async () => [], deleteGift: async () => ({}), duplicateGift: async () => ({}),
    getDashboard: async () => ({}), updateLgCardSettings: async () => ({}), getLocationById: async () => null,
  },
});
mock.module(path.resolve(here, '../services/business.onboarding.service.js'), {
  namedExports: { isOnboardingInProgress: async () => false, getOnboardingReadiness: async () => ({ giftCount: 0 }) },
});
mock.module(path.resolve(here, '../services/giftChange.service.js'), {
  namedExports: { getActiveChangeRequestsForGifts: async () => ({}), getCurrentChangeRequestForLocation: async () => null, dismissGiftChangeRequest: async () => ({}) },
});
mock.module(path.resolve(here, '../lib/storage.js'), { namedExports: { uploadLocationImage: async () => 'x' } });

const ctrl = await import('../controllers/business.lg.controller.js');

function call(handler, { params = {}, body = {} } = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; },
      set() { return this; },
    };
    const req = { params: { locationId: store.ownedLocation, ...params }, body, partner: { partnerId: 'p1', profileId: 'u1', role: 'owner' }, headers: {}, get: () => undefined };
    handler(req, res, (err) => resolve({ status: err?.status ?? 500, body: { message: err?.message } }));
  });
}

beforeEach(() => { calls.length = 0; store.gifts.clear(); });

test('an incomplete Gift saves as a draft (title / price missing), never published', async () => {
  const r = await call(ctrl.createGift, { body: { save_as_draft: true, type: 'offer', title_nl: '', title_en: '', price_cents: null, validity_days: null } });
  assert.equal(r.status, 201);
  assert.equal(r.body.status, 'draft');
  const sent = calls.find((c) => c.op === 'create').body;
  assert.equal(sent.title_nl, null);
  assert.equal('save_as_draft' in sent, false);
  assert.equal(calls.some((c) => c.op === 'publish'), false);
});

test('without the draft flag the full rules still apply', async () => {
  const r = await call(ctrl.createGift, { body: { type: 'offer', title_nl: '', title_en: '' } });
  assert.equal(r.status, 400);
  assert.ok(r.body.errors.title);
});

test('a draft still needs a Gift type and valid formats for what is filled in', async () => {
  assert.equal((await call(ctrl.createGift, { body: { save_as_draft: true } })).status, 400);
  const short = await call(ctrl.createGift, { body: { save_as_draft: true, type: 'offer', validity_days: 30 } });
  assert.equal(short.status, 400);
  assert.ok(short.body.errors.validity_days);
});

test('empty amounts and NaN numbers in a draft are "not filled in", not errors', async () => {
  const r = await call(ctrl.createGift, { body: { save_as_draft: true, type: 'value', enabled_value_cents: [], price_cents: Number.NaN, value_cents: 0 } });
  assert.equal(r.status, 201);
  const sent = calls.find((c) => c.op === 'create').body;
  assert.equal(sent.enabled_value_cents, null);
  assert.equal(sent.price_cents, null);
  assert.equal(sent.value_cents, null);
});

test('saving again updates the SAME Gift (no second record)', async () => {
  const first = await call(ctrl.createGift, { body: { save_as_draft: true, type: 'offer', title_nl: 'Diner' } });
  const again = await call(ctrl.updateGift, { params: { giftId: first.body.id }, body: { save_as_draft: true, type: 'offer', title_nl: 'Diner voor twee', price_cents: 5000 } });
  assert.equal(again.status, 200);
  assert.equal(again.body.id, first.body.id);
  assert.equal(calls.filter((c) => c.op === 'create').length, 1);
  assert.equal(store.gifts.size, 1);
});

test('a live Gift is never turned back into a draft', async () => {
  store.gifts.set('live1', { id: 'live1', location_id: store.ownedLocation, status: 'published', type: 'offer' });
  const r = await call(ctrl.updateGift, { params: { giftId: 'live1' }, body: { save_as_draft: true, title_nl: 'x' } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'not_a_draft');
  assert.equal(calls.length, 0);
});

test("another business's location or Gift is not reachable", async () => {
  const other = await call(ctrl.createGift, { params: { locationId: 'loc-other' }, body: { save_as_draft: true, type: 'offer' } });
  assert.equal(other.status, 404);
  store.gifts.set('theirs', { id: 'theirs', location_id: 'loc-other', status: 'draft', type: 'offer' });
  const r = await call(ctrl.updateGift, { params: { giftId: 'theirs' }, body: { save_as_draft: true, title_nl: 'x' } });
  assert.equal(r.status, 404);
  assert.equal(calls.length, 0);
});
