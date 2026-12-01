/**
 * Likes & Wishlist V3 FINAL (client package 1 Dec 2026, migration 263): identity, the nine-item cap, replace, Like linkage, owner scope,
 * sharing / revoking and the public payload. lg_wishlist_put is modelled here with the semantics of the SQL function (one step, no await
 * in between, like the real row-locked transaction); the SQL itself is checked on PGlite by scripts/verify-wishlist-migration.mjs.
 * Run: node --test --experimental-test-module-mocks __tests__/wishlist.v3.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const W = await import('../services/lg.wishlist.service.js');
const { getLikedIds } = await import('../services/likes.service.js');
const controller = await import('../controllers/lg.wishlist.controller.js');

const ME = 'cust-me';
const OTHER = 'cust-other';
let clock = Date.parse('2026-12-01T10:00:00Z');
const tick = () => new Date((clock += 1000)).toISOString();

// lg_wishlist_put, same rules as the SQL function
function wishlistPut(a) {
  const rows = db.rows;
  let wl = rows('lg_wishlists').find((r) => r.customer_id === a.p_customer_id);
  if (!wl) { wl = { id: randomUUID(), customer_id: a.p_customer_id, created_at: tick() }; rows('lg_wishlists').push(wl); }
  const mine = () => rows('lg_wishlist_items').filter((i) => i.wishlist_id === wl.id);
  const existing = mine().find((i) => i.kind === a.p_kind && (a.p_kind === 'choice' ? i.location_id === a.p_location_id : i.gift_id === a.p_gift_id));
  if (existing) return { status: 'exists', item_id: existing.id, replaced_item_id: null, liked_new: false };
  if (a.p_replace_item_id) {
    const victim = mine().find((i) => i.id === a.p_replace_item_id);
    if (!victim) return { status: 'replace_not_found', item_id: null, replaced_item_id: null, liked_new: false };
    db.tables.lg_wishlist_items = rows('lg_wishlist_items').filter((i) => i !== victim);
  }
  if (mine().length >= 9) return { status: 'full', item_id: null, replaced_item_id: null, liked_new: false };
  const item = { id: randomUUID(), wishlist_id: wl.id, kind: a.p_kind, location_id: a.p_location_id, gift_id: a.p_gift_id, created_at: tick() };
  rows('lg_wishlist_items').push(item);
  const liked = rows('likes').some((l) => l.customer_id === a.p_customer_id && l.entity_type === 'gift' && l.entity_id === a.p_gift_id);
  if (!liked) rows('likes').push({ id: randomUUID(), customer_id: a.p_customer_id, entity_type: 'gift', entity_id: a.p_gift_id, created_at: tick() });
  return { status: 'added', item_id: item.id, replaced_item_id: a.p_replace_item_id ?? null, liked_new: !liked };
}
const originalRpc = db.client.rpc;
db.client.rpc = async (name, args) => {
  if (name !== 'lg_wishlist_put') return originalRpc(name, args);
  db.rpcCalls.push({ name, args });
  await new Promise((r) => setImmediate(r));
  return { data: wishlistPut(args), error: null };
};

const items = (customer = ME) => {
  const wl = db.rows('lg_wishlists').find((r) => r.customer_id === customer);
  return wl ? db.rows('lg_wishlist_items').filter((i) => i.wishlist_id === wl.id) : [];
};
const liked = (giftId, customer = ME) => db.rows('likes').some((l) => l.customer_id === customer && l.entity_type === 'gift' && l.entity_id === giftId);
const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };
const surprise = (id, extra = {}) => ({ id, location_id: IDS.location, type: 'offer', title_nl: `Verrassing ${id}`, title_en: `Surprise ${id}`, price_cents: 3900, status: 'published', availability_state: 'live', image_url: `https://stub.invalid/${id}.jpg`, ...extra });
const choice = (id, extra = {}) => ({ id, location_id: IDS.location, type: 'value', title_nl: 'Tegoed', title_en: 'Credit', price_cents: 2500, value_cents: 2500, status: 'published', availability_state: 'live', sort_order: 5, ...extra });

beforeEach(() => {
  db.reset();
  seedBusiness();
  db.seed('profiles', [
    { id: ME, name: 'Sophie de Vries', email: 'sophie@example.com' },
    { id: OTHER, name: 'bas', email: 'bas@example.com' },
  ]);
  db.seed('gifts', [choice('choice-25'), choice('choice-100', { price_cents: 10000, value_cents: 10000, sort_order: 9 })]);
});

test('Choice: one wish per business, linked to the source Gift, liked on add; other Choice offers are the same wish and not liked', async () => {
  const r = await W.addWish(ME, { gift_id: IDS.gift });
  assert.equal(r.status, 'added');
  assert.equal(r.kind, 'choice');
  assert.deepEqual(items().map((i) => [i.kind, i.location_id, i.gift_id]), [['choice', IDS.location, IDS.gift]]);
  assert.ok(liked(IDS.gift), 'source Gift liked');
  const again = await W.addWish(ME, { gift_id: 'choice-25' });
  assert.equal(again.status, 'exists');
  assert.equal(items().length, 1);
  assert.equal(liked('choice-25'), false, 'no auto-like of an unrelated offer');
  const ids = await W.getWishIdentities(ME);
  assert.deepEqual(ids.wish_choice_location_ids, [IDS.location], 'every Choice page of this business reads as wished');
  assert.deepEqual(ids.wish_source_gift_ids, [IDS.gift]);
});

test('removing a Choice wish from ANY of the business\'s Choice pages keeps the original Like', async () => {
  await W.addWish(ME, { gift_id: IDS.gift });
  await W.removeWishForGift(ME, 'choice-100');
  assert.equal(items().length, 0);
  assert.ok(liked(IDS.gift));
});

test('Surprise: one wish per Gift id; a Surprise and the Choice of the same business coexist', async () => {
  await W.addWish(ME, { gift_id: IDS.gift });
  assert.equal((await W.addWish(ME, { gift_id: IDS.offer })).status, 'added');
  assert.equal((await W.addWish(ME, { gift_id: IDS.offer })).status, 'exists');
  db.seed('gifts', [surprise('s2')]);
  assert.equal((await W.addWish(ME, { gift_id: 's2' })).status, 'added');
  assert.deepEqual(items().map((i) => i.kind).sort(), ['choice', 'surprise', 'surprise']);
  await W.removeWishForGift(ME, IDS.offer);
  assert.deepEqual(items().map((i) => i.gift_id).sort(), [IDS.gift, 's2'].sort());
  assert.ok(liked(IDS.offer), 'removing a wish keeps its Like');
});

test('nine-item cap: the tenth distinct wish is refused with the nine current wishes and changes nothing', async () => {
  for (let n = 1; n <= 9; n += 1) { db.seed('gifts', [surprise(`s${n}`)]); await W.addWish(ME, { gift_id: `s${n}` }); }
  db.seed('gifts', [surprise('s10')]);
  let err;
  try { await W.addWish(ME, { gift_id: 's10' }); } catch (e) { err = e; }
  assert.equal(err?.code, 'wishlist_full');
  assert.equal(err.status, 409);
  assert.equal(err.wishlist.items.length, 9);
  assert.equal(items().length, 9);
  assert.equal(liked('s10'), false, 'nothing liked on a refused add');
  assert.equal((await W.addWish(ME, { gift_id: 's3' })).status, 'exists', 'an existing wish never triggers the full prompt');
});

test('replace: atomic, the old wish leaves, its Like stays, the incoming source is liked; another account\'s wish cannot be replaced', async () => {
  for (let n = 1; n <= 9; n += 1) { db.seed('gifts', [surprise(`s${n}`)]); await W.addWish(ME, { gift_id: `s${n}` }); }
  db.seed('gifts', [surprise('s10'), surprise('o1')]);
  await W.addWish(OTHER, { gift_id: 'o1' });
  const foreign = items(OTHER)[0].id;
  assert.equal(await code(() => W.addWish(ME, { gift_id: 's10', replace_item_id: foreign })), 'replace_not_found');
  assert.equal(items(OTHER).length, 1);
  const victim = items().find((i) => i.gift_id === 's4');
  const r = await W.addWish(ME, { gift_id: 's10', replace_item_id: victim.id });
  assert.equal(r.status, 'added');
  assert.equal(r.replaced_item_id, victim.id);
  assert.equal(items().length, 9);
  assert.ok(!items().some((i) => i.id === victim.id));
  assert.ok(liked('s4') && liked('s10'));
});

test('concurrent adds never exceed nine and never duplicate', async () => {
  for (let n = 1; n <= 7; n += 1) { db.seed('gifts', [surprise(`s${n}`)]); await W.addWish(ME, { gift_id: `s${n}` }); }
  for (let n = 20; n < 26; n += 1) db.seed('gifts', [surprise(`s${n}`)]);
  const results = await Promise.allSettled([
    ...[20, 21, 22, 23, 24, 25].map((n) => W.addWish(ME, { gift_id: `s${n}` })),
    W.addWish(ME, { gift_id: 's20' }), W.addWish(ME, { gift_id: 's20' }),
  ]);
  assert.equal(items().length, 9);
  assert.equal(new Set(items().map((i) => i.gift_id)).size, 9, 'no duplicates');
  assert.ok(results.filter((x) => x.status === 'rejected').every((x) => x.reason.code === 'wishlist_full'));
});

test('only a live Gift can be added; unknown and malformed ids are refused', async () => {
  db.seed('gifts', [surprise('paused', { status: 'paused' }), surprise('sold', { quantity_limit: 1, quantity_sold: 1 })]);
  assert.equal(await code(() => W.addWish(ME, { gift_id: 'paused' })), 'not_available');
  assert.equal(await code(() => W.addWish(ME, { gift_id: 'sold' })), 'not_available');
  assert.equal(await code(() => W.addWish(ME, { gift_id: 'nope' })), 'gift_not_found');
  assert.equal(await code(() => W.addWish(ME, { gift_id: "x'; drop" })), 'invalid_request');
  assert.equal(items().length, 0);
});

test('owner scope: a customer cannot remove another account\'s wish', async () => {
  await W.addWish(OTHER, { gift_id: IDS.offer });
  const foreign = items(OTHER)[0].id;
  await W.addWish(ME, { gift_id: IDS.gift });
  assert.equal(await code(() => W.removeWishItem(ME, foreign)), 'not_found');
  assert.equal(items(OTHER).length, 1);
  assert.equal(await code(() => W.removeWishItem(ME, items()[0].id)), 'ok');
  assert.equal(items().length, 0);
  assert.ok(liked(IDS.gift), 'Manage remove keeps the Like');
});

test('"Uit beide verwijderen" removes the linked wish and the Like; other wishes and Likes stay', async () => {
  await W.addWish(ME, { gift_id: IDS.gift });
  await W.addWish(ME, { gift_id: IDS.offer });
  await W.unlikeWithWishes(ME, IDS.gift);
  assert.equal(liked(IDS.gift), false);
  assert.deepEqual(items().map((i) => i.gift_id), [IDS.offer]);
  assert.ok(liked(IDS.offer));
});

test('liked-ids carries the wish identities', async () => {
  await W.addWish(ME, { gift_id: IDS.offer });
  const ids = await getLikedIds(ME);
  assert.ok(ids.gift_ids.includes(IDS.offer));
  assert.deepEqual(ids.wish_surprise_gift_ids, [IDS.offer]);
  assert.deepEqual(ids.wish_source_gift_ids, [IDS.offer]);
});

test('owner view: newest first, unavailable wishes marked, Choice falls back to a live Choice offer of the business and has no amount', async () => {
  await W.addWish(ME, { gift_id: IDS.gift });
  await W.addWish(ME, { gift_id: IDS.offer });
  db.rows('gifts').find((g) => g.id === IDS.gift).status = 'paused'; // the source Choice offer goes off sale
  db.rows('gifts').find((g) => g.id === IDS.offer).availability_state = 'stopped_for_sale';
  const wl = await W.getWishlist(ME);
  assert.equal(wl.count, 2);
  assert.equal(wl.max, 9);
  assert.equal(wl.items[0].kind, 'surprise', 'newest first');
  const [s, c] = wl.items;
  assert.equal(s.available, false);
  assert.equal(s.price_cents, null);
  assert.equal(c.available, true);
  assert.equal(c.gift_id, 'choice-25', 'first live Choice offer in the business order');
  assert.equal(c.source_gift_id, IDS.gift, 'source link kept');
  assert.equal(c.price_cents, null, 'Choice never shows an amount');
  assert.equal(c.title_nl, 'Bistro Noor');
  for (const g of db.rows('gifts').filter((x) => x.type === 'value')) g.status = 'paused';
  const after = await W.getWishlist(ME);
  assert.equal(after.items.find((i) => i.kind === 'choice').available, false, 'no live Choice offer left = unavailable');
});

test('sharing: one stable token while active, revoke invalidates, re-sharing creates a new token, revoked never revives', async () => {
  await W.addWish(ME, { gift_id: IDS.offer });
  const a = await W.activateShare(ME);
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await W.activateShare(ME)).token, a.token, 'stable while active');
  assert.equal((await W.getWishlist(ME)).share.token, a.token);
  assert.equal((await W.getSharedWishlist(a.token)).items.length, 1);
  await W.revokeShare(ME);
  assert.equal(await code(() => W.getSharedWishlist(a.token)), 'wishlist_unavailable');
  assert.equal((await W.getWishlist(ME)).share.active, false);
  const b = await W.activateShare(ME);
  assert.notEqual(b.token, a.token);
  assert.equal(await code(() => W.getSharedWishlist(a.token)), 'wishlist_unavailable', 'old link stays dead');
  assert.equal((await W.getSharedWishlist(b.token)).items.length, 1);
  assert.equal(await code(() => W.getSharedWishlist('short')), 'wishlist_unavailable');
  assert.equal(await code(() => W.getSharedWishlist('x'.repeat(43))), 'wishlist_unavailable');
});

test('public payload: first name, available wishes only, live Surprise price, Choice without amount, nothing private', async () => {
  db.rows('likes').push({ id: 'l1', customer_id: ME, entity_type: 'location', entity_id: IDS.location, person_name: 'Mama', occasion_key: 'birthday' });
  await W.addWish(ME, { gift_id: IDS.gift });
  await W.addWish(ME, { gift_id: IDS.offer });
  db.seed('gifts', [surprise('gone')]);
  await W.addWish(ME, { gift_id: 'gone' });
  db.rows('gifts').find((g) => g.id === 'gone').availability_state = 'not_redeemable';
  db.rows('gifts').find((g) => g.id === IDS.offer).price_cents = 6100; // live price, not the price at wish time
  const { token } = await W.activateShare(ME);
  const pub = await W.getSharedWishlist(token);
  assert.equal(pub.first_name, 'Sophie');
  assert.deepEqual(Object.keys(pub).sort(), ['first_name', 'items']);
  assert.equal(pub.items.length, 2, 'unavailable wish omitted');
  const s = pub.items.find((i) => i.kind === 'surprise');
  const c = pub.items.find((i) => i.kind === 'choice');
  assert.equal(s.price_cents, 6100);
  assert.equal(c.price_cents, null);
  assert.equal(c.business_name, 'Bistro Noor');
  const text = JSON.stringify(pub);
  for (const secret of ['sophie@example.com', ME, 'Mama', 'birthday', 'de Vries', 'created_at', 'wishlist_id', 'source_gift_id']) assert.ok(!text.includes(secret), `leaks ${secret}`);
});

test('first name: an email-derived default name is never shown', () => {
  assert.equal(W.firstNameOf({ name: 'bas', email: 'bas@example.com' }), null);
  assert.equal(W.firstNameOf({ name: 'a@b.nl', email: 'x@y.nl' }), null);
  assert.equal(W.firstNameOf({ name: '  Anna   Maria Jansen ', email: 'am@x.nl' }), 'Anna');
  assert.equal(W.firstNameOf(null), null);
});

test('migration 263 not applied: the Wishlist reads empty, writes answer 503, the public link is unavailable', async () => {
  const missing = { code: '42P01', message: 'relation "lg_wishlists" does not exist' };
  db.failNext = { lg_wishlists: { select: missing } };
  const wl = await W.getWishlist(ME);
  assert.deepEqual([wl.count, wl.available], [0, false]);
  db.client.rpc = async () => ({ data: null, error: { code: '42883', message: 'function lg_wishlist_put does not exist' } });
  try {
    assert.equal(await code(() => W.addWish(ME, { gift_id: IDS.offer })), 'wishlist_unavailable');
  } finally {
    db.client.rpc = async (name, args) => (name === 'lg_wishlist_put' ? { data: wishlistPut(args), error: null } : originalRpc(name, args));
  }
  db.failNext = { lg_wishlist_shares: { select: { code: '42P01', message: 'relation "lg_wishlist_shares" does not exist' } } };
  assert.equal(await code(() => W.getSharedWishlist('y'.repeat(43))), 'wishlist_unavailable');
});

test('shared endpoint: no-store, noindex and no-referrer headers on success and on 404', async () => {
  const res = () => {
    const r = { headers: {}, code: 200, body: null };
    r.set = (k, v) => { r.headers[k] = v; return r; };
    r.status = (c) => { r.code = c; return r; };
    r.json = (b) => { r.body = b; return r; };
    return r;
  };
  const miss = res();
  await controller.getSharedWishlist({ params: { token: 'z'.repeat(43) } }, miss);
  assert.equal(miss.code, 404);
  assert.equal(miss.body.error, 'wishlist_unavailable');
  await W.addWish(ME, { gift_id: IDS.offer });
  const { token } = await W.activateShare(ME);
  const hit = res();
  await controller.getSharedWishlist({ params: { token } }, hit);
  assert.equal(hit.code, 200);
  for (const r of [miss, hit]) {
    assert.match(r.headers['Cache-Control'], /no-store/);
    assert.match(r.headers['X-Robots-Tag'], /noindex/);
    assert.equal(r.headers['Referrer-Policy'], 'no-referrer');
  }
  const owner = res();
  await controller.postWish({ customer: { customerId: ME }, body: { gift_id: 'unknown' } }, owner);
  assert.equal(owner.code, 404);
  assert.match(owner.headers['Cache-Control'], /no-store/);
});
