/**
 * LocalGifts for Kids, phase 1: every remaining public catalogue endpoint honours world=kids.
 *   Give match3 / counts3, Discover themes (max 9 rings, max 5 Gifts per ring), collections (404 when none), occasion pages
 *   (list hides pages without a Kids Gift), home carousels (empty rows hidden), Voor jou suggestions, Gift detail linked lists.
 * For each: only Kids-eligible Gifts in Kids, regular world unchanged, a bad world value is 400, one eligibility read per request.
 *
 * In-memory DB (voucherHarness createDb). The Kids eligibility, the Discover eligibility (lg.public.service.js) and the Give ranking
 * internals are stubbed: their own rules are covered by kids.test.js, discoverThemes.test.js and the give3 suites.
 * Run: node --test --experimental-test-module-mocks __tests__/kids.phase1.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './helpers/voucherHarness.js';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';

const here = path.dirname(fileURLToPath(import.meta.url));
const abs = (rel) => path.resolve(here, rel);

/** Every named export of a module as an inert stub, so modules importing it still load; `overrides` replace the ones used here. */
function stubExports(rel, overrides = {}) {
  const src = fs.readFileSync(abs(rel), 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  }
  const out = {};
  for (const n of names) out[n] = () => undefined;
  return { ...out, ...overrides };
}

// ── stubs ───────────────────────────────────────────────────────────────────
const db = createDb();
const kidsCalls = [];
const kidsIds = { child: new Set(), display: new Set() };
const discoverable = new Set(); // Gifts that pass the regular Discover eligibility
const listPublishedCalls = [];

mock.module(abs('../config/supabaseAdmin.js'), { defaultExport: db.client });
mock.module(abs('../services/kids.service.js'), {
  namedExports: stubExports('../services/kids.service.js', {
    KIDS_USE: { CHILD: 'child', DISPLAY: 'display' },
    getKidsEligibleGiftIds: async ({ use = 'child' } = {}) => { kidsCalls.push(use); return new Set(kidsIds[use]); },
    getPublicKidsFacts: async () => ({ min_age: 6, max_age: 12, supervision: 'recommended' }),
  }),
});

const getKidsEligibleGiftIdsStub = async ({ use = 'child' } = {}) => { kidsCalls.push(use); return new Set(kidsIds[use]); };
mock.module(abs('../services/lg.public.service.js'), {
  namedExports: stubExports('../services/lg.public.service.js', {
    listDiscoverableGiftsByIds: async (ids) => [...new Set(ids)].filter((id) => discoverable.has(id)).map((id) => ({ id, title_nl: `Gift ${id}` })),
    // Mirrors the real option handling: a precomputed Kids Set wins, else `kids` triggers the one eligibility read.
    listPublishedGifts: async (args = {}) => {
      listPublishedCalls.push(args);
      const kidsSet = args.kidsGiftIds ?? (args.kids ? await getKidsEligibleGiftIdsStub({ use: args.kids.use }) : null);
      const ids = (args.onlyGiftIds ?? [...discoverable]).filter((id) => discoverable.has(id) && (!kidsSet || kidsSet.has(id)));
      return { gifts: ids.map((id) => ({ id })), page: 1, limit: args.limit ?? 20, total: ids.length };
    },
    getPublishedGiftById: async (id) => ({
      id, type: 'value', title_nl: 'Bon',
      sibling_vouchers: [{ id, value_cents: 2500 }, { id: 'g-sib-adult', value_cents: 5000 }, { id: 'g-sib-kids', value_cents: 1000 }],
      equivalent_alternatives: [{ id: 'g-alt-adult' }, { id: 'g-alt-kids' }],
    }),
  }),
});

// Give ranking internals: the pool is simply every candidate within the budget, so the test sees exactly what reached matching.
mock.module(abs('../services/lg.give3.service.js'), {
  namedExports: stubExports('../services/lg.give3.service.js', {
    GIVE3_MATCHING_CONFIG_VERSION: 'test', GIVE3_ABOVE_BUDGET_MAX_CENTS: 2500,
    fetchGive3Candidates: async () => giveCandidates.map((c) => ({ ...c })),
    getMainBusinessCategories: async () => [],
    buildMatchContext: async () => ({}),
    buildMatchReasons: () => [],
    matchGive3: (candidates, query) => {
      const pool = candidates.filter((c) => query.budget.maxCents == null || c.price_cents <= query.budget.maxCents).map((gift) => ({ gift }));
      return { level: 2, strongestLevel: 2, broadened: false, canBroaden: false, pool, overallTop3: pool.slice(0, 3), top3ByCategory: [], bestMatch: pool[0] ?? null, aboveBudget: null, emptyStateCode: pool.length ? null : 'no_matches' };
    },
  }),
});
const TAXONOMY = { moments: [], preferences: [], relationships: [], occasions: [], participant_options: [], taxonomyVersion: 'tx', step2: { offer_groups: [], cuisines: [], diets: [], environment: [], accessibility: [], facilities: [], services: [] } };
mock.module(abs('../services/lg.give3.taxonomy.service.js'), { namedExports: stubExports('../services/lg.give3.taxonomy.service.js', { getGive3Taxonomy: async () => TAXONOMY }) });
mock.module(abs('../services/lg.give3.matchExplain.service.js'), { namedExports: stubExports('../services/lg.give3.matchExplain.service.js', { buildMatchResult: () => null }) });
mock.module(abs('../services/lg.give.results.service.js'), {
  namedExports: stubExports('../services/lg.give.results.service.js', {
    resolveActiveLocation: async () => ({ refPoint: null, activeLocation: null, activeLocationId: null }),
    fetchDisplayFieldsForGifts: async () => new Map(),
  }),
});
mock.module(abs('../services/lg.give.service.js'), { namedExports: stubExports('../services/lg.give.service.js', { getInventoryVersion: async () => 'inv' }) });
mock.module(abs('../services/lg.regions.service.js'), { namedExports: stubExports('../services/lg.regions.service.js', { resolveSelectionCentres: async () => [] }) });
mock.module(abs('../services/lg.questions.service.js'), {
  namedExports: stubExports('../services/lg.questions.service.js', { latestReturnSignals: async () => [], applyReturnBoost: (g) => g }),
});

const give3 = await import('../controllers/lg.give3.controller.js');
const themesCtl = await import('../controllers/lg.discoverThemes.controller.js');
const occasionCtl = await import('../controllers/lg.occasionPages.controller.js');
const carouselCtl = await import('../controllers/lg.homeCarousels.controller.js');
const voorJouCtl = await import('../controllers/lg.voorJou.controller.js');
const publicCtl = await import('../controllers/lg.public.controller.js');
const themesSvc = await import('../services/lg.discoverThemes.service.js');

// ── helpers ─────────────────────────────────────────────────────────────────
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HAARLEM = U(901);
let giveCandidates = [];

async function call(handler, { query = {}, params = {}, customer = null } = {}) {
  const res = {
    statusCode: 200, body: undefined, headers: {},
    status(s) { this.statusCode = s; return this; },
    json(b) { this.body = b; return this; },
    set(k, v) { this.headers[k] = v; return this; },
  };
  let nextErr = null;
  await handler({ query, params, customer }, res, (e) => { nextErr = e; });
  if (nextErr) throw nextErr;
  return res;
}

beforeEach(() => {
  db.reset();
  kidsCalls.length = 0;
  listPublishedCalls.length = 0;
  kidsIds.child = new Set();
  kidsIds.display = new Set();
  discoverable.clear();
  giveCandidates = [];
});

// ── 1. Give ─────────────────────────────────────────────────────────────────

function seedGive() {
  giveCandidates = [
    { gift_id: 'g-kids-1', price_cents: 1500 },
    { gift_id: 'g-kids-2', price_cents: 2000 },
    { gift_id: 'g-adult', price_cents: 1800 },
    { gift_id: 'g-child-only', price_cents: 1200 }, // fine for a child's own use, not as a present a child picks for an adult
  ];
  kidsIds.display = new Set(['g-kids-1', 'g-kids-2']);
  kidsIds.child = new Set(['g-kids-1', 'g-child-only']);
}
const BUDGET = { budget_min_cents: '1000', budget_max_cents: '5000' };

test('give/match3: Kids (display use) matches only display-safe Kids Gifts; one eligibility read', async () => {
  seedGive();
  const res = await call(give3.getGive3Match, { query: { ...BUDGET, world: 'kids', kids_use: 'display' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.total_matches, 2);
  assert.deepEqual(res.body.overall_top3.map((c) => c.gift_id).sort(), ['g-kids-1', 'g-kids-2']);
  assert.deepEqual(kidsCalls, ['display']);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('give/match3: world=kids without kids_use uses the child list', async () => {
  seedGive();
  const res = await call(give3.getGive3Match, { query: { ...BUDGET, world: 'kids' } });
  assert.deepEqual(res.body.overall_top3.map((c) => c.gift_id).sort(), ['g-child-only', 'g-kids-1']);
  assert.deepEqual(kidsCalls, ['child']);
});

test('give/match3: regular world unchanged and never reads Kids eligibility', async () => {
  seedGive();
  for (const world of [undefined, 'regular']) {
    const res = await call(give3.getGive3Match, { query: { ...BUDGET, ...(world ? { world } : {}) } });
    assert.equal(res.body.total_matches, 4);
  }
  assert.equal(kidsCalls.length, 0);
});

test('give/match3 + counts3: bad world or kids_use is 400', async () => {
  seedGive();
  for (const handler of [give3.getGive3Match, give3.getGive3Counts]) {
    assert.equal((await call(handler, { query: { ...BUDGET, world: 'teens' } })).statusCode, 400);
    assert.equal((await call(handler, { query: { ...BUDGET, world: 'kids', kids_use: 'adult' } })).statusCode, 400);
  }
  assert.equal(kidsCalls.length, 0);
});

test('give/counts3: Kids counts only eligible Gifts; regular counts all', async () => {
  seedGive();
  const kids = await call(give3.getGive3Counts, { query: { ...BUDGET, world: 'kids', kids_use: 'display' } });
  assert.equal(kids.statusCode, 200);
  assert.equal(kids.body.current_total, 2);
  assert.deepEqual(kidsCalls, ['display']);
  const regular = await call(give3.getGive3Counts, { query: BUDGET });
  assert.equal(regular.body.current_total, 4);
  assert.equal(kidsCalls.length, 1);
});

test('give/counts3: Kids with nothing eligible counts 0', async () => {
  seedGive();
  kidsIds.display = new Set();
  const res = await call(give3.getGive3Counts, { query: { ...BUDGET, world: 'kids', kids_use: 'display' } });
  assert.equal(res.body.current_total, 0);
});

// ── 2/3. Discover themes + collections ──────────────────────────────────────

const photo = (g, i = 1) => `https://img.test/${g}/${i}.jpg`;
function seedThemes({ themes = 1, giftsPerTheme = 3, slidesPerGift = 1 } = {}) {
  themesSvc.__setSchema259(true);
  db.seed('areas', [{ id: HAARLEM, name: 'Haarlem & Coast', slug: 'haarlem-coast', is_active: true, coordinates: { lat: 52.38, lng: 4.64 } }]);
  db.seed('cities', [{ id: U(801), name: 'Haarlem', area_id: HAARLEM, is_active: true, coordinates: { lat: 52.3885, lng: 4.6388 } }]);
  db.seed('locations', [{ id: U(701), name: 'Zaak', city_id: U(801) }]);
  const gifts = []; const posts = []; const rows = []; const colGifts = [];
  for (let t = 0; t < themes; t++) {
    const themeId = U(100 + t);
    rows.push({ id: themeId, slug: `story-${t}`, name_nl: `Story ${t}`, name_en: `Story ${t}`, area_id: HAARLEM, published: true, sort_order: t, created_at: '2026-12-01T00:00:00Z', content_version: 1 });
    for (let g = 0; g < giftsPerTheme; g++) {
      const giftId = `g-t${t}-${g}`;
      const images = Array.from({ length: slidesPerGift }, (_, i) => photo(giftId, i + 1));
      gifts.push({ id: giftId, title_nl: giftId, title_en: giftId, status: 'published', category: 'experiences', images, image_url: images[0], location_id: U(701) });
      discoverable.add(giftId);
      colGifts.push({ theme_id: themeId, gift_id: giftId, sort_order: g, created_at: '2026-12-01T00:00:00Z' });
      for (let i = 0; i < slidesPerGift; i++) {
        posts.push({ id: `p-${giftId}-${i}`, theme_id: themeId, gift_id: giftId, photo_url: images[i], media_type: 'photo', text_position: 'bottom_left', sort_order: g * 10 + i, created_at: '2026-12-01T00:00:00Z' });
      }
    }
  }
  db.seed('gifts', gifts); db.seed('discover_themes', rows); db.seed('discover_theme_posts', posts); db.seed('discover_theme_gifts', colGifts);
}

test('discover/themes: Kids keeps only eligible Gifts and drops a ring without one', async () => {
  seedThemes({ themes: 2, giftsPerTheme: 3 });
  kidsIds.child = new Set(['g-t0-1']); // ring 1 has no Kids Gift
  const res = await call(themesCtl.getPublic, { query: { area_id: HAARLEM, world: 'kids' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.themes.length, 1);
  assert.deepEqual(res.body.themes[0].posts.map((p) => p.gift_id), ['g-t0-1']);
  assert.deepEqual(kidsCalls, ['child']);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('discover/themes: Kids caps 9 rings and 5 Gifts per ring (several slides of one Gift count once)', async () => {
  seedThemes({ themes: 11, giftsPerTheme: 7, slidesPerGift: 2 });
  kidsIds.child = new Set(db.rows('gifts').map((g) => g.id));
  const res = await call(themesCtl.getPublic, { query: { area_id: HAARLEM, world: 'kids' } });
  assert.equal(res.body.themes.length, 9);
  for (const t of res.body.themes) {
    assert.equal(new Set(t.posts.map((p) => p.gift_id)).size, 5);
    assert.equal(t.posts.length, 10, 'both slides of each of the 5 Gifts');
  }
  assert.deepEqual(res.body.themes.map((t) => t.slug), Array.from({ length: 9 }, (_, i) => `story-${i}`), 'Admin order kept');
});

test('discover/themes: regular world unchanged (no caps, no Kids read); bad world 400', async () => {
  seedThemes({ themes: 11, giftsPerTheme: 7 });
  const res = await call(themesCtl.getPublic, { query: { area_id: HAARLEM } });
  assert.equal(res.body.themes.length, 11);
  assert.ok(res.body.themes.every((t) => t.posts.length === 7));
  assert.equal(res.headers['Cache-Control'], 'public, max-age=60');
  assert.equal(kidsCalls.length, 0);
  assert.equal((await call(themesCtl.getPublic, { query: { area_id: HAARLEM, world: 'grown-ups' } })).statusCode, 400);
});

test('collections/:slug: Kids lists only eligible Gifts, one eligibility read', async () => {
  seedThemes({ themes: 1, giftsPerTheme: 4 });
  kidsIds.child = new Set(['g-t0-0', 'g-t0-2']);
  const res = await call(themesCtl.getCollectionPublic, { params: { slug: 'story-0' }, query: { world: 'kids' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.gifts.map((g) => g.id), ['g-t0-0', 'g-t0-2']);
  assert.deepEqual(listPublishedCalls[0].onlyGiftIds, ['g-t0-0', 'g-t0-2']);
  assert.deepEqual(kidsCalls, ['child']);
  assert.equal(res.body.collection.gift_ids, undefined, 'ids stay internal');
});

test('collections/:slug: Kids 404 when the collection has no eligible Gift; regular still 200', async () => {
  seedThemes({ themes: 1, giftsPerTheme: 3 });
  kidsIds.child = new Set(['g-elsewhere']);
  const kids = await call(themesCtl.getCollectionPublic, { params: { slug: 'story-0' }, query: { world: 'kids' } });
  assert.equal(kids.statusCode, 404);
  assert.equal(kids.body.error, 'collection_not_found');
  const regular = await call(themesCtl.getCollectionPublic, { params: { slug: 'story-0' }, query: {} });
  assert.equal(regular.statusCode, 200);
  assert.equal(regular.body.gifts.length, 3);
  assert.equal(kidsCalls.length, 1);
  assert.equal((await call(themesCtl.getCollectionPublic, { params: { slug: 'story-0' }, query: { world: 'x' } })).statusCode, 400);
});

// ── 4. Occasion pages ───────────────────────────────────────────────────────

function seedOccasions() {
  const page = (id, key, order) => ({ id, key, title_nl: key, title_en: key, tile_label_nl: key, tile_label_en: key, countdown_rule: null, tile_image_url: '/x.jpg', active: true, display_order: order, created_at: '2026-01-01T00:00:00Z' });
  db.seed('give_occasion_pages', [page('op-1', 'verjaardag', 1), page('op-2', 'kerst', 2), page('op-3', 'bedankje', 3)]);
  db.seed('give_occasion_page_gifts', [
    { occasion_page_id: 'op-1', gift_id: 'g-kids', sort_order: 1 },
    { occasion_page_id: 'op-1', gift_id: 'g-adult', sort_order: 2 },
    { occasion_page_id: 'op-2', gift_id: 'g-adult', sort_order: 1 },
    { occasion_page_id: 'op-3', gift_id: 'g-kids-offline', sort_order: 1 }, // approved for Kids, but not on sale right now
  ]);
  for (const id of ['g-kids', 'g-adult']) discoverable.add(id);
  kidsIds.child = new Set(['g-kids', 'g-kids-offline']);
}

test('occasion-pages: Kids list hides pages without an eligible (and discoverable) Gift', async () => {
  seedOccasions();
  const res = await call(occasionCtl.listPublic, { query: { world: 'kids' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.occasions.map((o) => o.key), ['verjaardag']);
  assert.deepEqual(kidsCalls, ['child']);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('occasion-pages: regular list unchanged; bad world 400', async () => {
  seedOccasions();
  const res = await call(occasionCtl.listPublic, { query: {} });
  assert.deepEqual(res.body.occasions.map((o) => o.key), ['verjaardag', 'kerst', 'bedankje']);
  assert.equal(kidsCalls.length, 0);
  assert.equal((await call(occasionCtl.listPublic, { query: { world: 'kid' } })).statusCode, 400);
  assert.equal((await call(occasionCtl.getPublic, { params: { key: 'verjaardag' }, query: { world: 'kid' } })).statusCode, 400);
});

test('occasion-pages/:key: Kids shows only eligible linked Gifts; regular shows all', async () => {
  seedOccasions();
  const kids = await call(occasionCtl.getPublic, { params: { key: 'verjaardag' }, query: { world: 'kids' } });
  assert.deepEqual(kids.body.gifts.map((g) => g.id), ['g-kids']);
  assert.deepEqual(kidsCalls, ['child']);
  const regular = await call(occasionCtl.getPublic, { params: { key: 'verjaardag' }, query: {} });
  assert.deepEqual(regular.body.gifts.map((g) => g.id), ['g-kids', 'g-adult']);
  const empty = await call(occasionCtl.getPublic, { params: { key: 'kerst' }, query: { world: 'kids' } });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(empty.body.gifts, []);
});

// ── 5. Home carousels ───────────────────────────────────────────────────────

function seedCarousels() {
  db.seed('home_carousels', [
    { id: 'c-season', kind: 'seasonal', key: 'altijd', title_nl: 'Seizoen', title_en: 'Season', starts_md: '01-01', ends_md: '12-31', active: true, display_order: 1 },
    { id: 'c-ever', kind: 'evergreen', key: 'blij', title_nl: 'Blij', title_en: 'Happy', starts_md: null, ends_md: null, active: true, display_order: 2 },
  ]);
  db.seed('home_carousel_gifts', [
    { carousel_id: 'c-season', gift_id: 'g-adult', sort_order: 1 },
    { carousel_id: 'c-ever', gift_id: 'g-adult', sort_order: 1 },
    { carousel_id: 'c-ever', gift_id: 'g-kids', sort_order: 2 },
  ]);
  for (const id of ['g-kids', 'g-adult']) discoverable.add(id);
  kidsIds.child = new Set(['g-kids']);
}

test('home/carousels: Kids keeps only eligible Gifts and hides an empty row', async () => {
  seedCarousels();
  const res = await call(carouselCtl.getPublic, { query: { world: 'kids' } });
  assert.equal(res.body.seasonal, null);
  assert.deepEqual(res.body.evergreen.gifts.map((g) => g.id), ['g-kids']);
  assert.deepEqual(kidsCalls, ['child']);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('home/carousels: Kids with nothing eligible hides both rows; regular unchanged; bad world 400', async () => {
  seedCarousels();
  kidsIds.child = new Set();
  const none = await call(carouselCtl.getPublic, { query: { world: 'kids' } });
  assert.deepEqual(none.body, { seasonal: null, evergreen: null });
  const regular = await call(carouselCtl.getPublic, { query: {} });
  assert.deepEqual(regular.body.seasonal.gifts.map((g) => g.id), ['g-adult']);
  assert.deepEqual(regular.body.evergreen.gifts.map((g) => g.id), ['g-adult', 'g-kids']);
  assert.equal(kidsCalls.length, 1);
  assert.equal((await call(carouselCtl.getPublic, { query: { world: 'kids', kids_use: 'nope' } })).statusCode, 400);
});

// ── 6. Voor jou ─────────────────────────────────────────────────────────────

test('voor-jou/suggestions: Kids returns only eligible Gifts (one read); regular unchanged; bad world 400', async () => {
  for (const id of ['g-kids', 'g-adult', 'g-adult-2']) discoverable.add(id);
  kidsIds.child = new Set(['g-kids']);
  const kids = await call(voorJouCtl.getVoorJouSuggestionsHandler, { query: { world: 'kids' } });
  assert.equal(kids.statusCode, 200);
  assert.deepEqual(kids.body.gifts.map((g) => g.id), ['g-kids']);
  assert.deepEqual(listPublishedCalls[0].kids, { use: 'child' });
  assert.deepEqual(kidsCalls, ['child']);
  assert.equal(kids.headers['Cache-Control'], 'private, no-store');
  const regular = await call(voorJouCtl.getVoorJouSuggestionsHandler, { query: {} });
  assert.equal(regular.body.gifts.length, 3);
  assert.equal(listPublishedCalls[1].kids, null);
  assert.equal(kidsCalls.length, 1);
  assert.equal((await call(voorJouCtl.getVoorJouSuggestionsHandler, { query: { world: 'adults' } })).statusCode, 400);
});

// ── 7. Gift detail linked lists ─────────────────────────────────────────────

test('gifts/:id: in Kids the amount buttons and alternatives only link to Kids Gifts; one eligibility read', async () => {
  kidsIds.child = new Set(['g-main', 'g-sib-kids', 'g-alt-kids']);
  const res = await call(publicCtl.getGiftDetail, { params: { id: 'g-main' }, query: { world: 'kids' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.sibling_vouchers.map((v) => v.id), ['g-main', 'g-sib-kids']);
  assert.deepEqual(res.body.equivalent_alternatives.map((g) => g.id), ['g-alt-kids']);
  assert.deepEqual(res.body.kids, { min_age: 6, max_age: 12, supervision: 'recommended' });
  assert.deepEqual(kidsCalls, ['child']);
});

test('gifts/:id: regular world keeps every linked Gift and never reads Kids eligibility', async () => {
  const res = await call(publicCtl.getGiftDetail, { params: { id: 'g-main' }, query: {} });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.sibling_vouchers.length, 3);
  assert.equal(res.body.equivalent_alternatives.length, 2);
  assert.equal(res.body.kids, undefined);
  assert.equal(kidsCalls.length, 0);
});

// ── shared helper ───────────────────────────────────────────────────────────

test('kidsGiftIdsFromQuery: regular = no read, kids = one read with the right use, bad value = error', async () => {
  assert.deepEqual(await publicCtl.kidsGiftIdsFromQuery({}), { kids: null, ids: null });
  kidsIds.display = new Set(['g-1']);
  const r = await publicCtl.kidsGiftIdsFromQuery({ world: 'kids', kids_use: 'display' });
  assert.deepEqual([...r.ids], ['g-1']);
  assert.deepEqual(kidsCalls, ['display']);
  assert.ok((await publicCtl.kidsGiftIdsFromQuery({ world: 'nope' })).error);
  assert.equal(themesSvc.capSlidesToGifts([{ gift_id: 'a' }, { gift_id: 'a' }, { gift_id: 'b' }, { gift_id: 'c' }], 2).length, 3);
});
