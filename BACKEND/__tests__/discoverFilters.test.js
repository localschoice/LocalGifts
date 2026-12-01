/**
 * Ontdek filters (brief 1 Dec 2026, #7): per-category subcategory include / exclude, usage options, [SMOKE TEST] hiding, query parsing,
 * and backward compatibility of the old params. In-memory DB (voucherHarness createDb). Run:
 *   node --test --experimental-test-module-mocks __tests__/discoverFilters.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: db.client });
const { listPublishedGifts, listPlaces } = await import('../services/lg.public.service.js');
const { parseDiscoverQuery } = await import('../controllers/lg.public.controller.js');
const { effectiveUsageModes, buildSubcategoryRules, giftPassesSubcategoryRules } = await import('../services/lg.discoverFilters.service.js');

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MAIN = { shops: U(901), eat: U(902), exp: U(903), care: U(904) };
const SUB = { deli: U(801), groceries: U(802), flowers: U(803), lunch: U(811), activities: U(821), workshops: U(822), daysout: U(823) };
const LOC = { a: U(701), b: U(702), c: U(703) };

function seed() {
  db.reset();
  db.seed('main_categories', [
    { id: MAIN.shops, slug: 'shops', is_active: true }, { id: MAIN.eat, slug: 'eat-drink', is_active: true },
    { id: MAIN.exp, slug: 'experiences', is_active: true }, { id: MAIN.care, slug: 'services-care', is_active: true },
  ]);
  db.seed('category_labels', [
    { id: SUB.deli, main_category_id: MAIN.shops }, { id: SUB.groceries, main_category_id: MAIN.shops }, { id: SUB.flowers, main_category_id: MAIN.shops },
    { id: SUB.lunch, main_category_id: MAIN.eat },
    { id: SUB.activities, main_category_id: MAIN.exp }, { id: SUB.workshops, main_category_id: MAIN.exp }, { id: SUB.daysout, main_category_id: MAIN.exp },
  ]);
  db.seed('partners', [{ id: U(600), onboarding_status: 'live', active: true }]);
  db.seed('locations', [
    { id: LOC.a, name: 'Deli Haarlem', active: true, partner_id: U(600), service_location: ['at_business'] },
    { id: LOC.b, name: 'Atelier', active: true, partner_id: U(600), service_location: ['at_home'] },
    { id: LOC.c, name: '[SMOKE TEST] Shop 123', active: true, partner_id: U(600), service_location: [] },
  ]);
  const g = (n, title, loc, label, extra = {}) => ({
    id: U(n), title_nl: title, title_en: title, type: 'offer', status: 'published', price_cents: 2500, location_id: loc, end_date: null,
    quantity_limit: null, quantity_sold: 0, category_label_id: label ?? null, category_label: label ? { is_active: true } : null, created_at: `2026-11-${10 + n}`, ...extra,
  });
  db.seed('gifts', [
    g(1, 'Kaasplank', LOC.a, SUB.deli),
    g(2, 'Boodschappenpakket', LOC.a, SUB.groceries),
    g(3, 'Boeket', LOC.a, SUB.flowers),
    g(4, 'Lunch', LOC.a, SUB.lunch, { type: 'value', usage_options: ['pickup'] }),
    g(5, 'Diner zonder sub', LOC.a, null),
    g(6, 'Klimmen', LOC.b, SUB.activities),
    g(7, 'Keramiek workshop', LOC.b, SUB.workshops),
    g(8, 'Dagje Zandvoort', LOC.b, SUB.daysout),
    g(9, 'Escape room zonder sub', LOC.b, null),
    g(10, 'Massage', LOC.b, null),
    g(11, 'Testcadeau', LOC.c, SUB.deli),
    g(12, '[SMOKE TEST] Diner', LOC.a, SUB.lunch),
  ]);
  const cat = (gift, main) => ({ gift_id: U(gift), category_id: main });
  db.seed('gift_give_category', [
    cat(1, MAIN.shops), cat(2, MAIN.shops), cat(3, MAIN.shops), cat(4, MAIN.eat), cat(5, MAIN.eat),
    cat(6, MAIN.exp), cat(7, MAIN.exp), cat(8, MAIN.exp), cat(9, MAIN.exp), cat(10, MAIN.care), cat(11, MAIN.shops), cat(12, MAIN.eat),
  ]);
}

const titles = (res) => res.gifts.map((x) => x.title_nl).sort();

test('acceptance check: Winkels + Eten & Drinken + Ervaringen, Delicatessen under Winkels, Workshops excluded', async () => {
  seed();
  const res = await listPublishedGifts({
    categories: ['shops', 'eat_drink', 'experiences'], subcategories: [SUB.deli], excludeSubcategories: [SUB.workshops], limit: 50,
  });
  assert.deepEqual(titles(res), ['Dagje Zandvoort', 'Diner zonder sub', 'Escape room zonder sub', 'Kaasplank', 'Klimmen', 'Lunch'].sort());
  assert.equal(res.total, 6);
  // Places: same rule, one place per business with matching Gifts
  const places = await listPlaces({ categories: ['shops', 'eat_drink', 'experiences'], subcategories: [SUB.deli], excludeSubcategories: [SUB.workshops] });
  assert.equal(places.total, 2);
  assert.equal(places.places.find((p) => p.id === LOC.b).eligible_gift_count, 3);
});

test('categories stay independent: a chip narrows only its own category', async () => {
  seed();
  const onlyShops = await listPublishedGifts({ categories: ['shops'], subcategories: [SUB.deli] });
  assert.deepEqual(titles(onlyShops), ['Kaasplank']);
  const two = await listPublishedGifts({ categories: ['shops', 'experiences'], subcategories: [SUB.deli, SUB.workshops], limit: 50 });
  assert.deepEqual(titles(two), ['Kaasplank', 'Keramiek workshop']);
  const all = await listPublishedGifts({ categories: ['shops', 'experiences'], limit: 50 });
  assert.equal(all.total, 7);
});

test('include beats exclude inside one category; a subcategory of an unselected category is ignored', async () => {
  seed();
  const r = await listPublishedGifts({ categories: ['experiences'], subcategories: [SUB.activities, SUB.lunch], excludeSubcategories: [SUB.workshops] });
  assert.deepEqual(titles(r), ['Klimmen']);
});

test('backward compatible: subcategories without a category filter globally; exclude without category removes globally', async () => {
  seed();
  const old = await listPublishedGifts({ subcategories: [SUB.deli, SUB.workshops], limit: 50 });
  assert.deepEqual(titles(old), ['Kaasplank', 'Keramiek workshop']);
  const ex = await listPublishedGifts({ excludeSubcategories: [SUB.workshops], limit: 50 });
  assert.equal(ex.total, 9);
  assert.ok(!titles(ex).includes('Keramiek workshop'));
});

test('[SMOKE TEST] Gifts and Gifts of [SMOKE TEST] businesses never show; LG_SHOW_SMOKE_TEST=1 shows them', async () => {
  seed();
  const r = await listPublishedGifts({ limit: 50 });
  assert.equal(r.total, 10);
  assert.ok(!titles(r).some((t) => t.includes('SMOKE') || t === 'Testcadeau'));
  process.env.LG_SHOW_SMOKE_TEST = '1';
  try { assert.equal((await listPublishedGifts({ limit: 50 })).total, 12); } finally { delete process.env.LG_SHOW_SMOKE_TEST; }
});

test('usage options: Gift own options, else the business-wide service location; any-of', async () => {
  seed();
  assert.deepEqual(titles(await listPublishedGifts({ usage: ['pickup'] })), ['Lunch']);
  const atHome = await listPublishedGifts({ usage: ['at_home'], limit: 50 });
  assert.deepEqual(titles(atHome), ['Dagje Zandvoort', 'Escape room zonder sub', 'Keramiek workshop', 'Klimmen', 'Massage'].sort());
  const onSite = await listPublishedGifts({ usage: ['on_site'], limit: 50 });
  assert.equal(onSite.total, 4); // LOC.a Gifts except Lunch (own options = pickup only)
  const both = await listPublishedGifts({ usage: ['on_site', 'pickup'], limit: 50 });
  assert.equal(both.total, 5);
});

test('usage + type + price combine with the category rules', async () => {
  seed();
  const r = await listPublishedGifts({ categories: ['eat_drink'], usage: ['pickup', 'on_site'], giftType: 'value', priceMax: 3000 });
  assert.deepEqual(titles(r), ['Lunch']);
  const none = await listPublishedGifts({ categories: ['eat_drink'], giftType: 'value', priceMin: 3000 });
  assert.equal(none.total, 0);
});

test('effectiveUsageModes: business preferences win over service_location; delivery on sale adds delivery', () => {
  assert.deepEqual([...effectiveUsageModes({ giftUsage: null, businessUsage: ['pickup'], serviceLocation: ['at_business'] })], ['pickup']);
  assert.deepEqual([...effectiveUsageModes({ serviceLocation: [] })], ['on_site']);
  assert.deepEqual([...effectiveUsageModes({ giftUsage: ['on_site'], deliveryOnSale: true })].sort(), ['delivery', 'on_site']);
  const rules = buildSubcategoryRules(['shops'], new Map([[SUB.deli, 'shops']]), [SUB.deli]);
  assert.equal(giftPassesSubcategoryRules({ category_label_id: SUB.deli }, ['shops'], rules), true);
  assert.equal(giftPassesSubcategoryRules({ category_label_id: null }, ['shops'], rules), false);
});

test('query parsing: exclude_subcategories and usage, validated; old params unchanged', () => {
  const p = parseDiscoverQuery({ category: 'shops,experiences', subcategories: SUB.deli, exclude_subcategories: `${SUB.workshops},${SUB.daysout}`, usage: 'on_site,at_home', gift_type: 'value', price_min: '1000' });
  assert.deepEqual(p.categories, ['shops', 'experiences']);
  assert.deepEqual(p.subcategories, [SUB.deli]);
  assert.deepEqual(p.excludeSubcategories, [SUB.workshops, SUB.daysout]);
  assert.deepEqual(p.usage, ['on_site', 'at_home']);
  assert.equal(p.giftType, 'value');
  assert.equal(p.priceMin, 1000);
  assert.ok(parseDiscoverQuery({ usage: 'teleport' }).error);
  assert.ok(parseDiscoverQuery({ exclude_subcategories: 'nope' }).error);
  const old = parseDiscoverQuery({ category: 'eat_drink', subcategories: SUB.lunch });
  assert.equal(old.excludeSubcategories, undefined);
  assert.equal(old.usage, undefined);
});
