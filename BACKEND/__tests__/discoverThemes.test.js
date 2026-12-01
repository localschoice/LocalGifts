/**
 * Discover theme circles (migration 251, brief 04) + story / collection / video additions (migration 259, brief 1 Dec #6 #9 #10): region resolution, photos -> posts, free order across Gifts and businesses, offline
 * Gift = posts gone, circle only with >= 1 available post, per-post edit, validation, delete, missing table.
 * In-memory DB (voucherHarness createDb), Discover eligibility stubbed. Run:
 *   node --test --experimental-test-module-mocks __tests__/discoverThemes.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// Gift video is off by default (hidden until Cloudflare); these tests cover the feature itself, so switch it on here.
process.env.GIFT_VIDEO_ENABLED = 'true';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
const eligibleIds = new Set();
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: db.client });
mock.module(path.resolve(here, '../services/lg.public.service.js'), {
  namedExports: { listDiscoverableGiftsByIds: async (ids) => ids.filter((id) => eligibleIds.has(id)).map((id) => ({ id })) },
});
const svc = await import('../services/lg.discoverThemes.service.js');

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HAARLEM = U(901); const ROTTERDAM = U(902);
const photos = (g, n) => Array.from({ length: n }, (_, i) => `https://img.test/${g}/${i + 1}.jpg`);

function seed() {
  db.reset();
  eligibleIds.clear();
  db.seed('areas', [
    { id: HAARLEM, name: 'Haarlem & Coast', slug: 'haarlem-coast', is_active: true, coordinates: { lat: 52.38, lng: 4.64 } },
    { id: ROTTERDAM, name: 'Rotterdam Area', slug: 'rotterdam-area', is_active: true, coordinates: { lat: 51.92, lng: 4.48 } },
  ]);
  db.seed('cities', [
    { id: U(801), name: 'Haarlem', area_id: HAARLEM, is_active: true, coordinates: { lat: 52.3885, lng: 4.6388 } },
    { id: U(802), name: 'Zandvoort', area_id: HAARLEM, is_active: true, coordinates: { lat: 52.3713, lng: 4.5331 } },
    { id: U(803), name: 'Rotterdam', area_id: ROTTERDAM, is_active: true, coordinates: { lat: 51.9244, lng: 4.4777 } },
  ]);
  db.seed('locations', [
    { id: U(701), name: 'Café De Test', city_id: U(801) },
    { id: U(702), name: 'Bakkerij Zand', city_id: U(802) },
    { id: U(703), name: 'Spa Haarlem', city_id: null, coordinates: { lat: 52.385, lng: 4.64 } }, // no city: nearest city decides
    { id: U(704), name: 'Atelier Noord', city_id: U(801) },
    { id: U(705), name: 'Rotterdam Bites', city_id: U(803) },
  ]);
  db.seed('gifts', [
    { id: U(1), title_nl: 'Ontbijt op bed', title_en: 'Breakfast in bed', status: 'published', category: 'eat_drink', images: photos(1, 5), image_url: photos(1, 5)[0], location_id: U(701) },
    { id: U(2), title_nl: 'Taart', title_en: 'Cake', status: 'published', category: 'eat_drink', images: [], image_url: 'https://img.test/2/only.jpg', location_id: U(702) },
    { id: U(3), title_nl: 'Massage', title_en: 'Massage', status: 'published', category: 'services_care', images: photos(3, 2), location_id: U(703) },
    { id: U(4), title_nl: 'Workshop', title_en: 'Workshop', status: 'published', category: 'experiences', images: photos(4, 3), location_id: U(704) },
    { id: U(5), title_nl: 'Rotterdam lunch', title_en: 'Rotterdam lunch', status: 'published', category: 'eat_drink', images: photos(5, 1), location_id: U(705) },
    { id: U(6), title_nl: 'Concept', title_en: 'Draft', status: 'draft', category: 'shops', images: photos(6, 1), location_id: U(701) },
  ]);
  for (const n of [1, 2, 3, 4, 5]) eligibleIds.add(U(n));
}

async function newTheme(extra = {}) {
  return svc.adminCreateTheme({ name_nl: 'Ontbijt op bed', name_en: 'Breakfast in bed', area_id: HAARLEM, published: true, ...extra });
}
const publicThemes = (p = { areaId: HAARLEM }) => svc.getDiscoverThemes(p);

// ─── Pure helpers ─────────────────────────────────────────────────────────────

test('giftPhotos: images first, legacy image_url fallback, blanks and duplicates dropped', () => {
  assert.deepEqual(svc.giftPhotos({ images: ['a', 'b', 'a', ''], image_url: 'z' }), ['a', 'b']);
  assert.deepEqual(svc.giftPhotos({ images: [], image_url: 'z' }), ['z']);
  assert.deepEqual(svc.giftPhotos({ images: null, image_url: null }), []);
});

test('pickArea: area id, city id, city / "Regio" name, nearest point, else Haarlem', () => {
  const areas = [{ id: 'h', name: 'Haarlem & Coast', slug: 'haarlem-coast', coordinates: { lat: 52.38, lng: 4.64 } }, { id: 'r', name: 'Rotterdam Area', slug: 'rotterdam-area', coordinates: { lat: 51.92, lng: 4.48 } }, { id: 'x', name: 'Off', slug: 'off', is_active: false }];
  const cities = [{ id: 'c1', name: 'Haarlem', area_id: 'h', coordinates: { lat: 52.3885, lng: 4.6388 } }, { id: 'c3', name: 'Rotterdam', area_id: 'r', coordinates: { lat: 51.9244, lng: 4.4777 } }];
  assert.equal(svc.pickArea({ areaId: 'r' }, areas, cities).id, 'r');
  assert.equal(svc.pickArea({ areaId: 'x' }, areas, cities).id, 'h', 'inactive area ignored');
  assert.equal(svc.pickArea({ cityId: 'c3' }, areas, cities).id, 'r');
  assert.equal(svc.pickArea({ city: 'rotterdam' }, areas, cities).id, 'r');
  assert.equal(svc.pickArea({ city: 'Regio Rotterdam' }, areas, cities).id, 'r');
  assert.equal(svc.pickArea({ city: 'Rotterdam Area' }, areas, cities).id, 'r', 'area name');
  assert.equal(svc.pickArea({ lat: 51.93, lng: 4.47 }, areas, cities).id, 'r');
  assert.equal(svc.pickArea({ lat: 50.85, lng: 5.69 }, areas, cities).id, 'h', 'far away -> default');
  assert.equal(svc.pickArea({}, areas, cities).id, 'h');
  assert.deepEqual(svc.areaLabel({ name: 'Haarlem & Coast' }), { nl: 'Haarlem & Coast', en: 'Haarlem & Coast' });
  assert.deepEqual(svc.areaLabel({ name: 'x', name_nl: 'Regio Haarlem', name_en: 'Haarlem region' }), { nl: 'Regio Haarlem', en: 'Haarlem region' });
});

test('areaOfLocation: city first, else nearest city within 10 km', () => {
  const cities = [{ id: 'c1', area_id: 'h', coordinates: { lat: 52.3885, lng: 4.6388 } }];
  assert.equal(svc.areaOfLocation({ city_id: 'c1' }, cities), 'h');
  assert.equal(svc.areaOfLocation({ city_id: null, coordinates: { lat: 52.39, lng: 4.64 } }, cities), 'h');
  assert.equal(svc.areaOfLocation({ city_id: null, coordinates: { lat: 51.9, lng: 4.4 } }, cities), null);
  assert.equal(svc.areaOfLocation(null, cities), null);
});

test('themeCategory: own category wins, else the most common Gift category', () => {
  assert.equal(svc.themeCategory({ category: 'shops' }, [{ category: 'eat_drink' }]), 'shops');
  assert.equal(svc.themeCategory({ category: null }, [{ category: 'experiences' }, { category: 'eat_drink' }, { category: 'eat_drink' }]), 'eat_drink');
  assert.equal(svc.themeCategory({ category: null }, [{ category: 'experiences' }, { category: 'eat_drink' }]), 'experiences', 'tie = first');
  assert.equal(svc.themeCategory({ category: null }, []), null);
});

test('validateTheme / validatePost', () => {
  assert.deepEqual(svc.validateTheme({ name_nl: ' ', name_en: 'x'.repeat(41), area_id: 'nope' }).errors, { name_nl: 'required', name_en: 'too_long', area_id: 'invalid_area' });
  assert.equal(svc.validateTheme({ name_nl: 'a', name_en: 'b', area_id: HAARLEM, thumbnail_url: 'javascript:alert(1)' }).errors.thumbnail_url, 'invalid_media');
  assert.equal(svc.validateTheme({ name_nl: 'a', name_en: 'b', area_id: HAARLEM, category: 'cars' }).errors.category, 'invalid_category');
  assert.deepEqual(svc.validateTheme({ published: false }, { existing: {} }).value, { published: false });
  assert.deepEqual(svc.validatePost({ headline_nl: '  Nog even blijven liggen.  ', description_nl: '', text_position: 'top_right' }).value, { headline_nl: 'Nog even blijven liggen.', description_nl: null, text_position: 'top_right' });
  assert.equal(svc.validatePost({ text_position: 'top_left' }).value.text_position, 'top_right', 'older Admin value maps to top right');
  assert.equal(svc.validatePost({ text_position: 'center' }).errors.text_position, 'invalid_position');
  assert.equal(svc.validatePost({ description_en: 'x'.repeat(161) }).errors.description_en, 'too_long');
});

// ─── Acceptance (brief p2 / p3) ───────────────────────────────────────────────

test('three of five photos -> exactly three posts, each its own photo, all opening the same Gift', async () => {
  seed();
  const t = await newTheme();
  const picked = [photos(1, 5)[0], photos(1, 5)[2], photos(1, 5)[4]];
  const detail = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: picked });
  assert.equal(detail.posts.length, 3);
  assert.deepEqual(detail.posts.map((p) => p.photo_url), picked);
  assert.ok(detail.posts.every((p) => p.gift_id === U(1) && p.headline_nl === 'Ontbijt op bed' && p.headline_en === 'Breakfast in bed' && p.text_position === 'bottom_left' && p.hidden_reason === null));
  const pub = await publicThemes();
  assert.equal(pub.themes.length, 1);
  assert.deepEqual(pub.themes[0].posts.map((p) => p.photo_url), picked);
  assert.ok(pub.themes[0].posts.every((p) => p.gift_id === U(1) && p.business_name === 'Café De Test'));
  assert.equal(pub.themes[0].category, 'eat_drink');
  assert.equal(pub.themes[0].thumbnail_url, picked[0], 'no own thumbnail -> first post photo');
  assert.deepEqual(pub.area, { id: HAARLEM, name: { nl: 'Haarlem & Coast', en: 'Haarlem & Coast' } });
});

test('one photo from four businesses, reorder, the viewer follows the order; interleave two patterns; order survives reopening', async () => {
  seed();
  const t = await newTheme({ category: 'experiences' });
  await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
  await svc.adminAddPosts(t.id, { gift_id: U(2), photo_urls: ['https://img.test/2/only.jpg'] });
  await svc.adminAddPosts(t.id, { gift_id: U(3), photo_urls: [photos(3, 2)[1]] });
  let d = await svc.adminAddPosts(t.id, { gift_id: U(4), photo_urls: [photos(4, 3)[0]] });
  assert.deepEqual(d.posts.map((p) => p.business_name), ['Café De Test', 'Bakkerij Zand', 'Spa Haarlem', 'Atelier Noord']);
  const [a, b, c, e] = d.posts.map((p) => p.id);
  d = await svc.adminOrderPosts(t.id, [e, c, a, b]);
  let pub = await publicThemes();
  assert.deepEqual(pub.themes[0].posts.map((p) => [p.business_name, p.gift_id]), [['Atelier Noord', U(4)], ['Spa Haarlem', U(3)], ['Café De Test', U(1)], ['Bakkerij Zand', U(2)]]);
  assert.equal(pub.themes[0].category, 'experiences', 'Admin ring colour');

  // Both patterns: two more photos of Gift 1, interleaved between the other businesses.
  d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[1], photos(1, 5)[3]] });
  const [x, y] = d.posts.slice(-2).map((p) => p.id);
  await svc.adminOrderPosts(t.id, [x, e, a, c, y, b]);
  const reopened = await svc.adminGetTheme(t.id);
  assert.deepEqual(reopened.posts.map((p) => p.id), [x, e, a, c, y, b]);
  pub = await publicThemes();
  assert.deepEqual(pub.themes[0].posts.map((p) => p.gift_id), [U(1), U(4), U(1), U(3), U(1), U(2)]);
  await assert.rejects(svc.adminOrderPosts(t.id, [x, e, a]), { code: 'invalid_order' });
  await assert.rejects(svc.adminOrderPosts(t.id, [x, x, e, a, c, y]), { code: 'invalid_order' });
});

test('a Gift taken offline loses its posts automatically; a circle shows only with >= 1 available post', async () => {
  seed();
  const t1 = await newTheme();
  const t2 = await newTheme({ name_nl: 'Wellness', name_en: 'Wellness' });
  await svc.adminAddPosts(t1.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
  await svc.adminAddPosts(t1.id, { gift_id: U(2), photo_urls: ['https://img.test/2/only.jpg'] });
  await svc.adminAddPosts(t2.id, { gift_id: U(3), photo_urls: [photos(3, 2)[0]] });
  assert.equal((await publicThemes()).themes.length, 2);

  eligibleIds.delete(U(1)); // offline
  let pub = await publicThemes();
  assert.deepEqual(pub.themes.find((t) => t.id === t1.id).posts.map((p) => p.gift_id), [U(2)]);
  const admin = await svc.adminGetTheme(t1.id);
  assert.equal(admin.posts.find((p) => p.gift_id === U(1)).hidden_reason, 'not_live');

  eligibleIds.delete(U(3));
  pub = await publicThemes();
  assert.deepEqual(pub.themes.map((t) => t.id), [t1.id], 'theme without an available post has no circle');
  const list = await svc.adminListThemes();
  const row2 = list.themes.find((t) => t.id === t2.id);
  assert.equal(row2.available_post_count, 0);
  assert.equal(row2.is_visible, false);

  eligibleIds.add(U(1)); eligibleIds.add(U(3));
  assert.equal((await publicThemes()).themes.length, 2, 'back online = back');

  // A photo the business removed from the Gift disappears too.
  db.rows('gifts').find((g) => g.id === U(3)).images = [photos(3, 2)[1]];
  assert.equal((await publicThemes()).themes.length, 1);
  assert.equal((await svc.adminGetTheme(t2.id)).posts[0].hidden_reason, 'photo_removed');

  // Unpublished = no circle; other region = no circle.
  await svc.adminUpdateTheme(t1.id, { published: false });
  assert.equal((await publicThemes()).themes.length, 0);
  await svc.adminUpdateTheme(t1.id, { published: true });
  assert.equal((await publicThemes({ areaId: ROTTERDAM })).themes.length, 0);
  assert.equal((await publicThemes({ city: 'Haarlem' })).themes.length, 1, 'region from the city name');
  assert.equal((await publicThemes({ lat: 52.37, lng: 4.53 })).themes.length, 1, 'region from the reference point');
});

test('only LIVE Gifts of the theme region, only their own photos, no duplicates', async () => {
  seed();
  const t = await newTheme();
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(5), photo_urls: photos(5, 1) }), { code: 'gift_not_in_region' });
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(6), photo_urls: photos(6, 1) }), { code: 'gift_not_live' });
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: ['https://evil.test/x.jpg'] }), { code: 'unknown_photo' });
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [] }), { code: 'invalid_photos' });
  await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] }), { code: 'photo_already_added' });

  const found = await svc.adminSearchThemeGifts(t.id, '');
  assert.deepEqual(found.map((g) => g.id).sort(), [U(1), U(2), U(3), U(4)].sort(), 'LIVE Gifts of Haarlem only (Spa via nearest city)');
  const g1 = found.find((g) => g.id === U(1));
  assert.equal(g1.photos.length, 5);
  assert.deepEqual(g1.photos.map((p) => p.added), [true, false, false, false, false]);
  assert.deepEqual((await svc.adminSearchThemeGifts(t.id, 'zand')).map((g) => g.id), [U(2)], 'search by business');
  assert.deepEqual((await svc.adminSearchThemeGifts(t.id, 'breakfast')).map((g) => g.id), [U(1)], 'search by EN title');
});

test('editing one post changes only that post; cleared short text collapses; empty headline falls back to the Gift name', async () => {
  seed();
  const t = await newTheme();
  const d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: photos(1, 5).slice(0, 3) });
  const [p1, p2, p3] = d.posts;
  let after = await svc.adminUpdatePost(t.id, p2.id, { headline_nl: 'Nog even blijven liggen.', description_nl: 'Een ontbijtje voor twee, thuisbezorgd.', text_position: 'top_right' });
  const before = (id) => d.posts.find((p) => p.id === id);
  for (const id of [p1.id, p3.id]) {
    const now = after.posts.find((p) => p.id === id);
    for (const f of ['headline_nl', 'headline_en', 'description_nl', 'description_en', 'text_position', 'sort_order', 'photo_url']) assert.equal(now[f], before(id)[f], `${f} unchanged`);
  }
  let pub = (await publicThemes()).themes[0].posts.find((p) => p.id === p2.id);
  assert.deepEqual(pub.headline, { nl: 'Nog even blijven liggen.', en: 'Breakfast in bed' });
  assert.deepEqual(pub.description, { nl: 'Een ontbijtje voor twee, thuisbezorgd.', en: null });
  assert.equal(pub.text_position, 'top_right');

  after = await svc.adminUpdatePost(t.id, p2.id, { description_nl: '', headline_nl: '' });
  assert.equal(after.posts.find((p) => p.id === p2.id).description_nl, null);
  pub = (await publicThemes()).themes[0].posts.find((p) => p.id === p2.id);
  assert.equal(pub.description.nl, null);
  assert.equal(pub.headline.nl, 'Ontbijt op bed');
  await assert.rejects(svc.adminUpdatePost(t.id, p2.id, { text_position: 'middle' }), { code: 'validation_failed' });
  await assert.rejects(svc.adminUpdatePost(t.id, U(999), {}), { code: 'not_found' });
});

test('create / publish / unpublish / delete theme and delete one post', async () => {
  seed();
  await assert.rejects(svc.adminCreateTheme({ name_nl: 'a', name_en: 'b', area_id: U(999) }), { code: 'validation_failed' });
  const t1 = await newTheme({ published: false });
  const t2 = await newTheme({ name_nl: 'Lunchen', name_en: 'Lunch' });
  assert.ok(t2.sort_order > t1.sort_order, 'new theme goes last');
  assert.equal(t1.published, false);
  const d = await svc.adminAddPosts(t2.id, { gift_id: U(1), photo_urls: photos(1, 5).slice(0, 2) });
  const left = await svc.adminDeletePost(t2.id, d.posts[0].id);
  assert.deepEqual(left.posts.map((p) => p.id), [d.posts[1].id]);
  await svc.adminUpdateTheme(t2.id, { thumbnail_url: 'https://img.test/thumb.jpg' });
  assert.equal((await publicThemes()).themes[0].thumbnail_url, 'https://img.test/thumb.jpg');
  await svc.adminDeleteTheme(t2.id);
  assert.equal(await svc.adminGetTheme(t2.id), null);
  assert.equal(db.rows('discover_theme_posts').filter((p) => p.theme_id === t2.id).length, 0, 'posts deleted with the theme');
  await assert.rejects(svc.adminDeleteTheme(t2.id), { code: 'not_found' });
  const list = await svc.adminListThemes();
  assert.equal(list.available, true);
  assert.deepEqual(list.themes.map((t) => t.id), [t1.id]);
  assert.ok(list.areas.some((a) => a.id === HAARLEM));
});

test('migration 251 not applied: public = no themes, Admin list = unavailable, writes = 503', async () => {
  seed();
  db.failNext = { discover_themes: { select: { code: '42P01', message: 'relation "discover_themes" does not exist' } } };
  assert.deepEqual((await publicThemes()).themes, []);
  db.failNext = { discover_themes: { select: { code: '42P01', message: 'relation "discover_themes" does not exist' } } };
  assert.equal((await svc.adminListThemes()).available, false);
  db.failNext = { discover_themes: { insert: { code: '42P01', message: 'relation "discover_themes" does not exist' } } };
  await assert.rejects(svc.adminCreateTheme({ name_nl: 'a', name_en: 'b', area_id: HAARLEM, sort_order: 5 }), { status: 503 });
});

// ─── 1 Dec 2026: stories (#6), collections (#10), video slides (#9) ─────────────────────────────────────────────────────────────────

const VIDEO = 'https://x.supabase.co/storage/v1/object/public/gift-videos/gift-media/loc/clip.mp4';
function seedVideo() {
  db.rows('gifts').find((g) => g.id === U(1)).video_url = VIDEO;
  db.seed('gift_media_videos', [{ id: U(600), location_id: U(701), url: VIDEO, status: 'ready', duration_seconds: 9.5, storage_path: 'gift-media/loc/clip.mp4' }]);
}

test('new story: readable unique slug, purple mixed indicator, description', async () => {
  seed();
  const a = await newTheme();
  const b = await newTheme({ category: 'mixed', description_nl: 'Verras iemand met ontbijt.', description_en: 'Surprise someone with breakfast.' });
  assert.equal(a.slug, 'ontbijt-op-bed');
  assert.equal(b.slug, 'ontbijt-op-bed-2');
  assert.equal(b.category, 'mixed');
  assert.equal(svc.slugify('Café & Crème brûlée!'), 'cafe-creme-brulee');
  assert.equal(svc.uniqueSlug('x', ['x', 'x-2']), 'x-3');
  await svc.adminAddPosts(b.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
  const pub = (await publicThemes()).themes.find((t) => t.id === b.id);
  assert.equal(pub.category, 'mixed', 'Admin-selected purple indicator wins');
  assert.equal(pub.slug, 'ontbijt-op-bed-2');
  assert.deepEqual(pub.description, { nl: 'Verras iemand met ontbijt.', en: 'Surprise someone with breakfast.' });
  assert.equal(svc.validateTheme({ name_nl: 'a', name_en: 'b', area_id: HAARLEM, description_nl: 'x'.repeat(201) }).errors.description_nl, 'too_long');
});

test('cover: first photo by default, Admin picks another photo slide (clears an upload), never a video', async () => {
  seed(); seedVideo();
  const t = await newTheme();
  let d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[1], photos(1, 5)[3]], video_url: VIDEO });
  assert.equal(d.posts.at(-1).media_type, 'video');
  assert.equal((await publicThemes()).themes[0].cover_url, photos(1, 5)[1], 'first photo = default cover');
  await svc.adminUpdateTheme(t.id, { cover_post_id: d.posts[1].id });
  assert.equal((await publicThemes()).themes[0].cover_url, photos(1, 5)[3], 'chosen photo is the cover');
  assert.deepEqual((await publicThemes()).themes[0].posts.map((p) => p.id), d.posts.map((p) => p.id), 'cover choice does not change playback order');
  await assert.rejects(svc.adminUpdateTheme(t.id, { cover_post_id: d.posts[2].id }), { code: 'validation_failed' });
  await svc.adminUpdateTheme(t.id, { thumbnail_url: 'https://img.test/upload.jpg' });
  d = await svc.adminGetTheme(t.id);
  assert.equal(d.cover_post_id, null, 'an uploaded image replaces the chosen slide');
  assert.equal(d.cover_url, 'https://img.test/upload.jpg');
});

test('content version: adding a slide bumps it (content update), reorder does not, Reset now bumps it (manual)', async () => {
  seed();
  const t = await newTheme();
  let d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
  assert.equal(d.content_version, 2);
  assert.equal(d.last_reset_type, 'content_update');
  assert.ok(d.last_reset_at);
  d = await svc.adminAddPosts(t.id, { gift_id: U(2), photo_urls: ['https://img.test/2/only.jpg'] });
  assert.equal(d.content_version, 3);
  d = await svc.adminOrderPosts(t.id, [d.posts[1].id, d.posts[0].id]);
  assert.equal(d.content_version, 3, 'reordering keeps the viewing status');
  const r = await svc.adminResetTheme(t.id);
  assert.equal(r.content_version, 4);
  assert.equal(r.last_reset_type, 'manual');
  assert.equal((await publicThemes()).themes[0].view_version, 4);
  await svc.adminUpdateTheme(t.id, { name_nl: 'Ander', published: true });
  assert.equal((await publicThemes()).themes[0].view_version, 4, 'text / activation edits do not reset');
});

test('video slides: the Gift video joins a story, plays with its duration, signed link; removing it prunes the slide and deactivates an empty story', async () => {
  seed(); seedVideo();
  const t = await newTheme();
  const solo = await newTheme({ name_nl: 'Alleen video', name_en: 'Video only' });
  await assert.rejects(svc.adminAddPosts(t.id, { gift_id: U(1), video_url: 'https://evil.test/x.mp4' }), { code: 'unknown_video' });
  const d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]], video_url: VIDEO });
  await svc.adminAddPosts(solo.id, { gift_id: U(1), video_url: VIDEO });
  const found = (await svc.adminSearchThemeGifts(t.id, 'ontbijt'))[0];
  assert.equal(found.video.url, VIDEO);
  assert.equal(found.video.added, true);
  let pub = await publicThemes();
  const story = pub.themes.find((x) => x.id === t.id);
  assert.deepEqual(story.posts.map((p) => p.media_type), ['photo', 'video']);
  assert.equal(story.posts[1].video_duration, 9.5);
  assert.equal(pub.themes.find((x) => x.id === solo.id).cover_url, photos(1, 5)[0], 'a story of only videos uses the Gift photo as cover');

  // The business removes the video: slides gone, other slides / order / links unchanged, the empty story is deactivated.
  db.rows('gifts').find((g) => g.id === U(1)).video_url = null;
  assert.equal((await svc.adminGetTheme(t.id)).posts[1].hidden_reason, 'video_removed', 'never a broken slide, even before pruning');
  const res = await svc.pruneRemovedVideoSlides(U(1));
  assert.deepEqual(res, { removed: 2, deactivated: 1 });
  const left = await svc.adminGetTheme(t.id);
  assert.deepEqual(left.posts.map((p) => p.id), [d.posts[0].id]);
  assert.equal((await svc.adminGetTheme(solo.id)).published, false);
  pub = await publicThemes();
  assert.deepEqual(pub.themes.map((x) => x.id), [t.id]);

  // A replacement video is never added by itself.
  db.rows('gifts').find((g) => g.id === U(1)).video_url = `${VIDEO}?v=2`;
  assert.deepEqual(await svc.pruneRemovedVideoSlides(U(1)), { removed: 0 });
  assert.equal((await svc.adminGetTheme(t.id)).posts.length, 1);
});

test('collection: slides seed the Gift list, Admin adds / orders Gifts, only LIVE Gifts of the region, inactive = not public', async () => {
  seed();
  const t = await newTheme({ description_nl: 'Verras iemand.', description_en: 'Surprise someone.' });
  await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: photos(1, 5).slice(0, 2) });
  await svc.adminAddPosts(t.id, { gift_id: U(2), photo_urls: ['https://img.test/2/only.jpg'] });
  let d = await svc.adminGetTheme(t.id);
  assert.deepEqual(d.collection_gifts.map((g) => g.gift_id), [U(1), U(2)], 'no duplicates, slide order');
  assert.equal(d.public_path, '/collections/ontbijt-op-bed');
  await assert.rejects(svc.adminSetCollectionGifts(t.id, [U(1), U(5)]), { code: 'gift_not_in_region' });
  await assert.rejects(svc.adminSetCollectionGifts(t.id, [U(1), U(6)]), { code: 'gift_not_live' });
  d = await svc.adminSetCollectionGifts(t.id, [U(4), U(2), U(1), U(4)]);
  assert.deepEqual(d.collection_gifts.map((g) => g.gift_id), [U(4), U(2), U(1)]);
  let c = await svc.getCollection('ontbijt-op-bed');
  assert.deepEqual(c.gift_ids, [U(4), U(2), U(1)]);
  assert.deepEqual(c.name, { nl: 'Ontbijt op bed', en: 'Breakfast in bed' });
  assert.deepEqual(c.description, { nl: 'Verras iemand.', en: 'Surprise someone.' });
  assert.equal(c.cover_url, photos(1, 5)[0]);
  eligibleIds.delete(U(2));
  c = await svc.getCollection('ontbijt-op-bed');
  assert.deepEqual(c.gift_ids, [U(4), U(1)], 'an offline Gift leaves the collection');
  assert.equal((await svc.adminGetTheme(t.id)).collection_gifts[1].hidden_reason, 'not_live');
  await svc.adminUpdateTheme(t.id, { published: false });
  assert.equal(await svc.getCollection('ontbijt-op-bed'), null, 'inactive collection is not public');
  assert.equal(await svc.getCollection('Bad Slug!'), null);
  assert.equal(await svc.getCollection('onbekend'), null);
});

test('before migration 259: stories keep working (photos, top_left stored, no slug / reset / collection writes)', async () => {
  seed();
  svc.__setSchema259(false);
  try {
    const t = await newTheme();
    assert.equal(t.slug, undefined);
    const d = await svc.adminAddPosts(t.id, { gift_id: U(1), photo_urls: [photos(1, 5)[0]] });
    await svc.adminUpdatePost(t.id, d.posts[0].id, { text_position: 'top_right' });
    assert.equal(db.rows('discover_theme_posts')[0].text_position, 'top_left', 'stored in the old column value');
    assert.equal((await publicThemes()).themes[0].posts[0].text_position, 'top_right', 'shown as top right');
    await assert.rejects(svc.adminResetTheme(t.id), { code: 'needs_migration_259' });
    await assert.rejects(svc.adminCreateTheme({ name_nl: 'a', name_en: 'b', area_id: HAARLEM, category: 'mixed' }), { code: 'needs_migration_259' });
    assert.equal(await svc.getCollection('ontbijt-op-bed'), null);
  } finally {
    svc.__setSchema259(true);
  }
});
