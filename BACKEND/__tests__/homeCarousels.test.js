/**
 * #37 Homepage carousels (migration 238): season window (Amsterdam, wrap-around, boundaries), one evergreen row, only eligible
 * Gifts in Admin order, empty row = hidden, missing table = both null, Admin validation and set-Gifts ordering.
 * In-memory DB (voucherHarness createDb), Discover eligibility stubbed. Run:
 *   node --test --experimental-test-module-mocks __tests__/homeCarousels.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
const eligibleIds = new Set();
const listCalls = [];
// The harness has no embed for the link table: add the linked Gift (what the real `gift:gifts(...)` embed returns).
const client = {
  ...db.client,
  from: (t) => {
    const q = db.client.from(t);
    if (t !== 'home_carousel_gifts') return q;
    const run = q.then.bind(q);
    q.then = (resolve, reject) => run((r) => resolve(Array.isArray(r.data) ? { ...r, data: r.data.map((l) => ({ ...l, gift: db.rows('gifts').find((g) => g.id === l.gift_id) ?? null })) } : r), reject);
    return q;
  },
};
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: client });
mock.module(path.resolve(here, '../services/lg.public.service.js'), {
  namedExports: {
    listDiscoverableGiftsByIds: async (ids, opts) => {
      listCalls.push({ ids, opts });
      return ids.filter((id) => eligibleIds.has(id)).map((id) => ({ id, title_nl: `Gift ${id}`, location: { name: 'Zaak' } }));
    },
  },
});
const svc = await import('../services/lg.homeCarousels.service.js');

const G = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (iso) => new Date(iso);

function seed() {
  db.reset();
  eligibleIds.clear();
  listCalls.length = 0;
  db.seed('home_carousels', [
    { id: 'c-ever', kind: 'evergreen', key: 'blij', title_nl: 'Cadeaus om blij van te worden', title_en: 'Gifts to make someone happy', subtitle_nl: 'Ontdek onze selectie van lokale cadeaus.', subtitle_en: 'Discover our selection of local gifts.', see_all_href: '/discover', background_image_url: null, starts_md: null, ends_md: null, active: true, display_order: 100 },
    { id: 'c-kerst', kind: 'seasonal', key: 'kerst', title_nl: 'Verras iemand met kerst', title_en: 'Surprise someone this Christmas', subtitle_nl: 'Bijzondere cadeaus', subtitle_en: 'Special gifts', see_all_href: '/give/occasions/kerst', background_image_url: '/home/carousel-kerst.jpg', starts_md: '11-15', ends_md: '12-26', active: true, display_order: 10 },
    { id: 'c-moeder', kind: 'seasonal', key: 'moederdag', title_nl: 'Verras mama', title_en: 'Surprise mum', subtitle_nl: null, subtitle_en: null, see_all_href: '/discover', background_image_url: null, starts_md: '04-20', ends_md: '05-12', active: true, display_order: 20 },
  ]);
  db.seed('gifts', [1, 2, 3, 4, 5].map((n) => ({ id: G(n), status: n === 5 ? 'draft' : 'published', location: { active: n !== 1 } })));
  db.seed('home_carousel_gifts', [
    { carousel_id: 'c-kerst', gift_id: G(3), sort_order: 10 },
    { carousel_id: 'c-kerst', gift_id: G(1), sort_order: 20 },
    { carousel_id: 'c-kerst', gift_id: G(2), sort_order: 30 },
    { carousel_id: 'c-ever', gift_id: G(5), sort_order: 20 },
    { carousel_id: 'c-ever', gift_id: G(4), sort_order: 10 },
  ]);
}

// ─── Season window ────────────────────────────────────────────────────────────

test('season window: inclusive boundaries in Amsterdam time', () => {
  assert.equal(svc.inSeasonWindow('11-15', '12-26', at('2026-11-15T00:30:00+01:00')), true);
  assert.equal(svc.inSeasonWindow('11-15', '12-26', at('2026-11-14T23:30:00+01:00')), false);
  assert.equal(svc.inSeasonWindow('11-15', '12-26', at('2026-12-26T23:59:00+01:00')), true);
  assert.equal(svc.inSeasonWindow('11-15', '12-26', at('2026-12-27T00:01:00+01:00')), false);
  // 14 Nov 23:30 UTC is already 15 Nov in Amsterdam.
  assert.equal(svc.inSeasonWindow('11-15', '12-26', at('2026-11-14T23:30:00Z')), true);
});

test('season window wraps over New Year (12-15..01-06)', () => {
  assert.equal(svc.inSeasonWindow('12-15', '01-06', at('2026-12-31T12:00:00+01:00')), true);
  assert.equal(svc.inSeasonWindow('12-15', '01-06', at('2027-01-06T12:00:00+01:00')), true);
  assert.equal(svc.inSeasonWindow('12-15', '01-06', at('2027-01-07T12:00:00+01:00')), false);
  assert.equal(svc.inSeasonWindow('12-15', '01-06', at('2026-12-14T12:00:00+01:00')), false);
  assert.equal(svc.inSeasonWindow('12-15', '01-06', at('2026-07-01T12:00:00+02:00')), false);
});

test('invalid window never matches; MM-DD validity', () => {
  assert.equal(svc.inSeasonWindow('13-01', '12-26', at('2026-12-01T12:00:00+01:00')), false);
  assert.equal(svc.inSeasonWindow(null, null, at('2026-12-01T12:00:00+01:00')), false);
  assert.equal(svc.isValidMonthDay('02-29'), true);
  assert.equal(svc.isValidMonthDay('02-30'), false);
  assert.equal(svc.isValidMonthDay('04-31'), false);
  assert.equal(svc.isValidMonthDay('4-1'), false);
});

test('activeSeason: picks the active row in its window, lowest display_order on overlap, ignores inactive / evergreen', () => {
  const rows = [
    { id: 'a', kind: 'seasonal', active: true, starts_md: '11-15', ends_md: '12-26', display_order: 20 },
    { id: 'b', kind: 'seasonal', active: true, starts_md: '12-01', ends_md: '12-31', display_order: 10 },
    { id: 'c', kind: 'seasonal', active: false, starts_md: '01-01', ends_md: '12-31', display_order: 0 },
    { id: 'e', kind: 'evergreen', active: true, starts_md: null, ends_md: null, display_order: 0 },
  ];
  assert.equal(svc.activeSeason(rows, at('2026-11-20T12:00:00+01:00')).id, 'a');
  assert.equal(svc.activeSeason(rows, at('2026-12-10T12:00:00+01:00')).id, 'b');
  assert.equal(svc.activeSeason(rows, at('2026-06-10T12:00:00+02:00')), null);
});

// ─── Public ─────────────────────────────────────────────────────────────────

test('public: Christmas season shows only eligible Gifts in Admin order; evergreen in its own order', async () => {
  seed();
  [G(1), G(3), G(4), G(5)].forEach((id) => eligibleIds.add(id)); // G(2) not eligible
  const r = await svc.getHomeCarousels({ lat: '52.38', lng: '4.63', now: at('2026-12-01T12:00:00+01:00') });
  assert.equal(r.seasonal.key, 'kerst');
  assert.deepEqual(r.seasonal.gifts.map((g) => g.id), [G(3), G(1)]);
  assert.deepEqual(r.seasonal.title, { nl: 'Verras iemand met kerst', en: 'Surprise someone this Christmas' });
  assert.equal(r.seasonal.background_image_url, '/home/carousel-kerst.jpg');
  assert.equal(r.seasonal.see_all_href, '/give/occasions/kerst');
  assert.equal(r.evergreen.key, 'blij');
  assert.deepEqual(r.evergreen.gifts.map((g) => g.id), [G(4), G(5)]);
  assert.deepEqual(listCalls[0].opts, { lat: '52.38', lng: '4.63' });
});

test('public: the seasonal occasion follows the date (May = Mother’s Day row, summer = none)', async () => {
  seed();
  [G(1), G(4)].forEach((id) => eligibleIds.add(id));
  db.seed('home_carousel_gifts', [{ carousel_id: 'c-moeder', gift_id: G(1), sort_order: 10 }]);
  const may = await svc.getHomeCarousels({ now: at('2027-05-01T12:00:00+02:00') });
  assert.equal(may.seasonal.key, 'moederdag');
  const summer = await svc.getHomeCarousels({ now: at('2027-07-01T12:00:00+02:00') });
  assert.equal(summer.seasonal, null);
  assert.equal(summer.evergreen.key, 'blij');
});

test('public: a carousel with no eligible Gift is null (hidden); inactive rows are not shown', async () => {
  seed();
  eligibleIds.add(G(4));
  let r = await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') });
  assert.equal(r.seasonal, null);
  assert.equal(r.evergreen.gifts.length, 1);
  db.rows('home_carousels').find((c) => c.id === 'c-ever').active = false;
  r = await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') });
  assert.deepEqual(r, { seasonal: null, evergreen: null });
});

test('public: migration not applied -> both null, never an error', async () => {
  seed();
  db.failNext = { home_carousels: { select: { code: '42P01', message: 'relation "home_carousels" does not exist' } } };
  assert.deepEqual(await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') }), { seasonal: null, evergreen: null });
  db.failNext = { home_carousels: { select: { code: 'PGRST205', message: "Could not find the table 'public.home_carousels'" } } };
  assert.deepEqual(await svc.adminListHomeCarousels(), { available: false, carousels: [] });
});

test('public: another DB error is not swallowed', async () => {
  seed();
  db.failNext = { home_carousels: { select: { code: '57014', message: 'timeout' } } };
  await assert.rejects(() => svc.getHomeCarousels(), (e) => e.code === '57014');
});

// ─── Admin validation ─────────────────────────────────────────────────────────

const seasonal = { kind: 'seasonal', key: 'pasen', title_nl: 'Verras iemand met Pasen', title_en: 'Surprise someone this Easter', starts_md: '03-20', ends_md: '04-10' };

test('validation: valid seasonal / evergreen bodies; defaults', () => {
  const r = svc.validateHomeCarousel(seasonal);
  assert.equal(r.errors, undefined);
  assert.equal(r.value.see_all_href, '/discover');
  const e = svc.validateHomeCarousel({ kind: 'evergreen', key: 'blij2', title_nl: 'a', title_en: 'b' });
  assert.equal(e.errors, undefined);
  assert.equal(e.value.starts_md, null);
});

test('validation: titles required, valid MM-DD, href must start with one "/", kind/key checked', () => {
  const r = svc.validateHomeCarousel({ ...seasonal, kind: 'banner', key: 'Pa sen', title_nl: ' ', starts_md: '02-30', ends_md: '', see_all_href: 'https://evil.example', background_image_url: 'javascript:alert(1)' });
  assert.equal(r.errors.kind, 'invalid_kind');
  assert.equal(r.errors.key, 'invalid_key');
  assert.equal(r.errors.title_nl, 'required');
  assert.equal(r.errors.see_all_href, 'invalid_href');
  assert.equal(r.errors.background_image_url, 'invalid_media');
  assert.equal(svc.validateHomeCarousel({ ...seasonal, starts_md: '02-30' }).errors.starts_md, 'invalid_date');
  assert.equal(svc.validateHomeCarousel({ ...seasonal, ends_md: '' }).errors.ends_md, 'required');
  assert.equal(svc.validateHomeCarousel({ ...seasonal, see_all_href: '//evil.example' }).errors.see_all_href, 'invalid_href');
  assert.equal(svc.validateHomeCarousel({ kind: 'evergreen', key: 'x2', title_nl: 'a', title_en: 'b', starts_md: '01-01' }).errors.starts_md, 'not_for_evergreen');
});

test('validation on update: kind and key immutable; partial updates validate only what is sent', () => {
  const existing = { kind: 'seasonal', key: 'kerst' };
  assert.equal(svc.validateHomeCarousel({ kind: 'evergreen' }, { existing }).errors.kind, 'kind_immutable');
  assert.equal(svc.validateHomeCarousel({ key: 'xmas' }, { existing }).errors.key, 'key_immutable');
  assert.deepEqual(svc.validateHomeCarousel({ active: false, display_order: 5 }, { existing }).value, { active: false, display_order: 5 });
  assert.equal(svc.validateHomeCarousel({ ends_md: '' }, { existing }).errors.ends_md, 'required');
  assert.equal(svc.validateHomeCarousel({ see_all_href: '' }, { existing }).errors.see_all_href, 'invalid_href');
});

// ─── Admin writes ─────────────────────────────────────────────────────────────

test('admin create: only one evergreen carousel; a seasonal one is created', async () => {
  seed();
  await assert.rejects(() => svc.adminCreateHomeCarousel({ kind: 'evergreen', key: 'nog-een', title_nl: 'a', title_en: 'b' }), (e) => e.status === 409 && e.code === 'evergreen_exists');
  const row = await svc.adminCreateHomeCarousel(seasonal);
  assert.equal(row.kind, 'seasonal');
  assert.equal(row.key, 'pasen');
  await assert.rejects(() => svc.adminCreateHomeCarousel({ ...seasonal, title_nl: '' }), (e) => e.status === 400 && e.fields.title_nl === 'required');
});

test('admin update: 404 for an unknown id, kind change refused', async () => {
  seed();
  await assert.rejects(() => svc.adminUpdateHomeCarousel('nope', { title_nl: 'x' }), (e) => e.status === 404);
  await assert.rejects(() => svc.adminUpdateHomeCarousel('c-kerst', { kind: 'evergreen' }), (e) => e.status === 400 && e.fields.kind === 'kind_immutable');
  const r = await svc.adminUpdateHomeCarousel('c-kerst', { starts_md: '11-20' });
  assert.equal(r.starts_md, '11-20');
});

test('admin set Gifts: replaces the list in the exact order given; unknown / invalid ids refused; hidden reasons shown', async () => {
  seed();
  eligibleIds.add(G(2));
  const out = await svc.adminSetHomeCarouselGifts('c-kerst', [G(2), G(5), G(1)]);
  const saved = db.rows('home_carousel_gifts').filter((l) => l.carousel_id === 'c-kerst').sort((a, b) => a.sort_order - b.sort_order).map((l) => l.gift_id);
  assert.deepEqual(saved, [G(2), G(5), G(1)]);
  assert.deepEqual(out.gifts.map((g) => g.gift_id), [G(2), G(5), G(1)]);
  assert.equal(out.gifts[0].hidden_reason, null);
  assert.equal(out.gifts[1].hidden_reason, 'draft');
  assert.equal(out.gifts[2].hidden_reason, 'business_inactive');
  await assert.rejects(() => svc.adminSetHomeCarouselGifts('c-kerst', [G(9)]), (e) => e.code === 'unknown_gift');
  await assert.rejects(() => svc.adminSetHomeCarouselGifts('c-kerst', ['not-a-uuid']), (e) => e.code === 'invalid_gift_ids');
  await assert.rejects(() => svc.adminSetHomeCarouselGifts('c-kerst', 'x'), (e) => e.code === 'invalid_gift_ids');
  // A refused call leaves the saved list untouched.
  assert.equal(db.rows('home_carousel_gifts').filter((l) => l.carousel_id === 'c-kerst').length, 3);
  await assert.rejects(() => svc.adminSetHomeCarouselGifts('nope', []), (e) => e.status === 404);
  const cleared = await svc.adminSetHomeCarouselGifts('c-kerst', []);
  assert.equal(cleared.gifts.length, 0);
});

test('admin list: linked counts and is_current for the season active today', async () => {
  seed();
  const { available, carousels } = await svc.adminListHomeCarousels(at('2026-12-01T12:00:00+01:00'));
  assert.equal(available, true);
  const by = Object.fromEntries(carousels.map((c) => [c.key, c]));
  assert.equal(by.kerst.linked_gift_count, 3);
  assert.equal(by.blij.linked_gift_count, 2);
  assert.equal(by.kerst.is_current, true);
  assert.equal(by.moederdag.is_current, false);
  assert.equal(by.blij.is_current, true);
  assert.equal(carousels[carousels.length - 1].kind, 'evergreen');
});
