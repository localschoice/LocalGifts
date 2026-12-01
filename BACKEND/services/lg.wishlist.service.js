/**
 * services/lg.wishlist.service.js
 *
 * Likes & Wishlist V3 FINAL (client package 1 Dec 2026, migration 263).
 *   Like     = a private Gift / Place save (services/likes.service.js, unchanged).
 *   Wishlist = up to nine Gifts the customer would love to receive; one list per account.
 * Identity: a Choice (Value) Gift is wished per BUSINESS (location), without an amount, and keeps the source Gift id the customer wished
 * from (its Like stays linked); a Surprise (Offer) is wished per Gift id. Adding a wish likes its source Gift; removing or replacing a wish
 * keeps that Like. The nine-item cap, the uniqueness and the replace are enforced in the database (lg_wishlist_put, a row lock per list).
 * Sharing: one high-entropy token while active; revoking invalidates it server-side; re-sharing creates a new token. The public read
 * returns the owner's first name and the AVAILABLE wishes only: never Likes, email, person / occasion associations or account details.
 * Every owner action is scoped to the signed-in customer's own Wishlist.
 */
import { randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { consumerAvailability } from '../lib/availability.js';
import { strengthenGiftSignals, unlikeEntity } from './likes.service.js';

export const WISHLIST_MAX = 9;
const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const ID_RE = /^[A-Za-z0-9-]{1,64}$/; // uuids (a malformed id is a 400/404, never a database error)

const GIFT_FIELDS = 'id, type, title_nl, title_en, price_cents, value_cents, image_url, images, status, end_date, quantity_limit, quantity_sold, is_flexible_value, enabled_value_cents, availability_state, sort_order, location_id, location:locations(id, name, images, city:cities(name), active, availability_state, partner_id, partner:partners(onboarding_status, active))';

function serviceError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// Migration 263 not applied yet: the Wishlist reads as empty and every write answers 503, so nothing else breaks.
function isMissingSchema(error) {
  if (!error) return false;
  const msg = error.message ?? '';
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code)) return true;
  return /lg_wishlist/.test(msg) && /does not exist|schema cache|could not find/i.test(msg);
}
const unavailable = () => serviceError(503, 'wishlist_unavailable', 'The Wishlist is not available yet');

export const wishKind = (gift) => (gift?.type === 'offer' ? 'surprise' : 'choice');

/** A Gift a customer can buy right now (the same consumer state the Gift page and checkout use). */
export function isGiftLive(gift) {
  if (!gift || !gift.location) return false;
  return consumerAvailability({ gift, location: gift.location }).state === 'live';
}

async function fetchGifts(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabaseAdmin.from('gifts').select(GIFT_FIELDS).in('id', unique);
  if (error) throw error;
  return new Map((data ?? []).map((g) => [g.id, g]));
}

/** Live Choice Gifts per business, in the business's own order (sort_order): the "existing business Gift selection". */
async function fetchLiveChoiceGifts(locationIds) {
  const unique = [...new Set(locationIds.filter(Boolean))];
  const out = new Map();
  if (!unique.length) return out;
  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select(GIFT_FIELDS)
    .in('location_id', unique)
    .eq('type', 'value')
    .eq('status', 'published')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  for (const g of data ?? []) {
    if (!isGiftLive(g)) continue;
    const list = out.get(g.location_id) ?? [];
    list.push(g);
    out.set(g.location_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.price_cents ?? 0) - (b.price_cents ?? 0));
  return out;
}

const firstImage = (list) => (Array.isArray(list) ? list.find((u) => typeof u === 'string' && u) ?? null : null);

/**
 * One wish as shown on a tile. Choice: the linked source Gift when it is live, otherwise the business's first live Choice Gift; the tile
 * shows the business name and "Zelf kiezen" without an amount. Surprise: the Gift itself with its live price.
 */
function shapeItem(item, giftsById, choiceByLocation) {
  const source = giftsById.get(item.gift_id) ?? null;
  let target = null;
  if (item.kind === 'surprise') target = isGiftLive(source) ? source : null;
  else target = isGiftLive(source) ? source : (choiceByLocation.get(item.location_id)?.[0] ?? null);
  const shown = target ?? source;
  const location = shown?.location ?? null;
  const isSurprise = item.kind === 'surprise';
  return {
    id: item.id,
    kind: item.kind,
    location_id: item.location_id,
    source_gift_id: item.gift_id,
    created_at: item.created_at,
    available: !!target,
    gift_id: target?.id ?? source?.id ?? item.gift_id, // the Gift page the tile opens
    title_nl: isSurprise ? (shown?.title_nl || shown?.title_en || null) : (location?.name ?? null),
    title_en: isSurprise ? (shown?.title_en || shown?.title_nl || null) : (location?.name ?? null),
    business_name: location?.name ?? null,
    city: location?.city?.name ?? null,
    image_url: isSurprise
      ? (shown?.image_url || firstImage(shown?.images) || firstImage(location?.images))
      : (firstImage(location?.images) || shown?.image_url || firstImage(shown?.images)),
    price_cents: isSurprise && target ? target.price_cents : null, // Choice never shows an amount
  };
}

async function hydrate(items) {
  const giftsById = await fetchGifts(items.map((i) => i.gift_id));
  const needFallback = items.filter((i) => i.kind === 'choice' && !isGiftLive(giftsById.get(i.gift_id))).map((i) => i.location_id);
  const choiceByLocation = await fetchLiveChoiceGifts(needFallback);
  return items.map((i) => shapeItem(i, giftsById, choiceByLocation));
}

async function findWishlist(customerId) {
  const { data, error } = await supabaseAdmin.from('lg_wishlists').select('id, customer_id, created_at').eq('customer_id', customerId).maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return { missing: true };
    throw error;
  }
  return data ?? null;
}

async function listItems(wishlistId) {
  const { data, error } = await supabaseAdmin
    .from('lg_wishlist_items')
    .select('id, wishlist_id, kind, location_id, gift_id, created_at')
    .eq('wishlist_id', wishlistId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); // newest first
}

async function activeShare(wishlistId) {
  const { data, error } = await supabaseAdmin
    .from('lg_wishlist_shares')
    .select('id, token, created_at')
    .eq('wishlist_id', wishlistId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/** The owner's Wishlist: items (newest first, unavailable ones marked), count, max and the share state. */
export async function getWishlist(customerId) {
  const wl = await findWishlist(customerId);
  if (!wl || wl.missing) return { id: null, items: [], count: 0, max: WISHLIST_MAX, share: { active: false, token: null }, available: !wl?.missing };
  const items = await hydrate(await listItems(wl.id));
  const share = await activeShare(wl.id);
  return { id: wl.id, items, count: items.length, max: WISHLIST_MAX, share: { active: !!share, token: share?.token ?? null }, available: true };
}

/** The raw identities only (liked-ids companion): which source Gifts carry a wish, which businesses hold a Choice wish. */
export async function getWishIdentities(customerId) {
  const wl = await findWishlist(customerId);
  if (!wl || wl.missing) return { wish_source_gift_ids: [], wish_choice_location_ids: [], wish_surprise_gift_ids: [] };
  const items = await listItems(wl.id);
  return {
    wish_source_gift_ids: [...new Set(items.map((i) => i.gift_id))],
    wish_choice_location_ids: items.filter((i) => i.kind === 'choice').map((i) => i.location_id),
    wish_surprise_gift_ids: items.filter((i) => i.kind === 'surprise').map((i) => i.gift_id),
  };
}

async function loadWishableGift(giftId) {
  if (typeof giftId !== 'string' || !ID_RE.test(giftId)) throw serviceError(400, 'invalid_request', 'gift_id is required');
  const gift = (await fetchGifts([giftId])).get(giftId);
  if (!gift) throw serviceError(404, 'gift_not_found', 'Gift not found');
  return gift;
}

/**
 * Add a wish from a Gift page (optionally replacing one of the owner's nine). Adds + likes the source Gift atomically. A tenth distinct
 * wish answers 409 wishlist_full with the current nine so the replace sheet can show them; nothing changes in that case.
 */
export async function addWish(customerId, { gift_id: giftId, replace_item_id: replaceItemId = null } = {}) {
  const gift = await loadWishableGift(giftId);
  if (!isGiftLive(gift)) throw serviceError(409, 'not_available', 'This Gift cannot be added right now');
  if (replaceItemId != null && (typeof replaceItemId !== 'string' || !ID_RE.test(replaceItemId))) throw serviceError(400, 'invalid_request', 'replace_item_id is invalid');
  const kind = wishKind(gift);
  const { data, error } = await supabaseAdmin.rpc('lg_wishlist_put', {
    p_customer_id: customerId,
    p_kind: kind,
    p_location_id: gift.location_id,
    p_gift_id: gift.id,
    p_replace_item_id: replaceItemId,
  });
  if (error) {
    if (isMissingSchema(error)) throw unavailable();
    if (/wishlist_full/.test(error.message ?? '')) throw Object.assign(serviceError(409, 'wishlist_full', 'Your Wishlist is full'), { wishlist: await getWishlist(customerId) });
    throw error;
  }
  const result = typeof data === 'string' ? JSON.parse(data) : data;
  if (result?.status === 'full') throw Object.assign(serviceError(409, 'wishlist_full', 'Your Wishlist is full'), { wishlist: await getWishlist(customerId) });
  if (result?.status === 'replace_not_found') throw serviceError(404, 'replace_not_found', 'The wish to replace is not on your Wishlist');
  if (result?.liked_new) await strengthenGiftSignals(customerId, gift.id);
  return { status: result?.status ?? 'added', item_id: result?.item_id ?? null, replaced_item_id: result?.replaced_item_id ?? null, liked_new: !!result?.liked_new, kind };
}

/** Remove one wish by its id (Manage). Only from the owner's own list; the Like stays. */
export async function removeWishItem(customerId, itemId) {
  if (typeof itemId !== 'string' || !ID_RE.test(itemId)) throw serviceError(404, 'not_found', 'Wish not found');
  const wl = await findWishlist(customerId);
  if (wl?.missing) throw unavailable();
  if (!wl) throw serviceError(404, 'not_found', 'Wish not found');
  const { data: found, error: readError } = await supabaseAdmin.from('lg_wishlist_items').select('id').eq('id', itemId).eq('wishlist_id', wl.id).maybeSingle();
  if (readError) throw readError;
  if (!found) throw serviceError(404, 'not_found', 'Wish not found');
  const { error } = await supabaseAdmin.from('lg_wishlist_items').delete().eq('id', itemId).eq('wishlist_id', wl.id);
  if (error) throw error;
  return { removed: itemId };
}

/**
 * Remove the wish a Gift page shows as active (Choice: the business's wish, from ANY of its Choice pages; Surprise: that Gift's wish).
 * The Like stays. Idempotent: nothing to remove is not an error.
 */
export async function removeWishForGift(customerId, giftId) {
  const gift = await loadWishableGift(giftId);
  const wl = await findWishlist(customerId);
  if (wl?.missing) throw unavailable();
  if (!wl) return { removed: null };
  let q = supabaseAdmin.from('lg_wishlist_items').delete().eq('wishlist_id', wl.id).eq('kind', wishKind(gift));
  q = wishKind(gift) === 'choice' ? q.eq('location_id', gift.location_id) : q.eq('gift_id', gift.id);
  const { error } = await q;
  if (error) throw error;
  return { removed: gift.id };
}

/**
 * "Uit beide verwijderen": unliking a Gift that is the source of a wish removes the linked wish(es) and the Like together. The wishes
 * go first: when the unlike then fails the caller still sees a consistent state (Like kept, linked wish gone) and can retry.
 */
export async function unlikeWithWishes(customerId, giftId) {
  if (typeof giftId !== 'string' || !ID_RE.test(giftId)) throw serviceError(400, 'invalid_request', 'gift_id is required');
  const wl = await findWishlist(customerId);
  if (wl && !wl.missing) {
    const { error } = await supabaseAdmin.from('lg_wishlist_items').delete().eq('wishlist_id', wl.id).eq('gift_id', giftId);
    if (error) throw error;
  }
  await unlikeEntity(customerId, 'gift', giftId);
  return { removed: giftId };
}

const newToken = () => randomBytes(32).toString('base64url'); // 256 bits, 43 characters

/** Activate sharing (WhatsApp / copy): the current active token, or a new one. One stable token while active. */
export async function activateShare(customerId) {
  let wl = await findWishlist(customerId);
  if (wl?.missing) throw unavailable();
  if (!wl) {
    const { error } = await supabaseAdmin.from('lg_wishlists').upsert({ customer_id: customerId }, { onConflict: 'customer_id', ignoreDuplicates: true });
    if (error) throw error;
    wl = await findWishlist(customerId);
    if (!wl) throw serviceError(500, 'wishlist_create_failed', 'Could not create the Wishlist');
  }
  const current = await activeShare(wl.id);
  if (current) return { token: current.token, active: true };
  const { data, error } = await supabaseAdmin.from('lg_wishlist_shares').insert({ wishlist_id: wl.id, token: newToken() }).select('token').single();
  if (error) {
    // two taps at once: the other request created the one active token, return it
    if (error.code === '23505') {
      const raced = await activeShare(wl.id);
      if (raced) return { token: raced.token, active: true };
    }
    throw error;
  }
  return { token: data.token, active: true };
}

/** Deactivate: the current link stops working at once. A later share creates a new token. */
export async function revokeShare(customerId) {
  const wl = await findWishlist(customerId);
  if (wl?.missing) throw unavailable();
  if (!wl) return { active: false };
  const { error } = await supabaseAdmin.from('lg_wishlist_shares').update({ revoked_at: new Date().toISOString() }).eq('wishlist_id', wl.id).is('revoked_at', null);
  if (error) throw error;
  return { active: false };
}

/** First name only, never an email-derived default name. */
export function firstNameOf(profile) {
  const name = typeof profile?.name === 'string' ? profile.name.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.includes('@')) return null;
  const local = typeof profile?.email === 'string' ? profile.email.split('@')[0].toLowerCase() : null;
  if (local && name.toLowerCase() === local) return null; // the Google sign-up fallback name = the email's local part: not shown
  return name.split(' ')[0].slice(0, 40);
}

/**
 * Public, anonymous: the shared Wishlist for a token. Unknown, malformed or revoked tokens are all the same 404. Only available wishes,
 * with the fields a Gift card needs; no item ids, timestamps, Likes, associations, email or account details.
 */
export async function getSharedWishlist(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw serviceError(404, 'wishlist_unavailable', 'This Wishlist is unavailable');
  const { data: share, error } = await supabaseAdmin.from('lg_wishlist_shares').select('wishlist_id, revoked_at').eq('token', token).maybeSingle();
  if (error) {
    if (isMissingSchema(error)) throw serviceError(404, 'wishlist_unavailable', 'This Wishlist is unavailable');
    throw error;
  }
  let wishlistId = share && !share.revoked_at ? share.wishlist_id : null;
  if (!share) {
    // Invite V2 #3 (migration 264): an invitation's own revocable Wishlist link resolves to the same payload (null = unavailable).
    const { resolveInviteWishlistToken } = await import('./lg.inviteWishlist.service.js');
    wishlistId = await resolveInviteWishlistToken(token);
  }
  if (!wishlistId) throw serviceError(404, 'wishlist_unavailable', 'This Wishlist is unavailable');
  const { data: wl, error: wlError } = await supabaseAdmin.from('lg_wishlists').select('id, customer_id').eq('id', wishlistId).maybeSingle();
  if (wlError) throw wlError;
  if (!wl) throw serviceError(404, 'wishlist_unavailable', 'This Wishlist is unavailable');
  const { data: profile } = await supabaseAdmin.from('profiles').select('name, email').eq('id', wl.customer_id).maybeSingle();
  const items = (await hydrate(await listItems(wl.id)))
    .filter((i) => i.available)
    .map((i) => ({ kind: i.kind, gift_id: i.gift_id, title_nl: i.title_nl, title_en: i.title_en, business_name: i.business_name, city: i.city, image_url: i.image_url, price_cents: i.price_cents }));
  return { first_name: firstNameOf(profile), items };
}
