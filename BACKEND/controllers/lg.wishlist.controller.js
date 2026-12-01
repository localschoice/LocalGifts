/**
 * controllers/lg.wishlist.controller.js
 *
 * Likes & Wishlist V3 (1 Dec 2026). Owner routes sit behind requireCustomerAuth (routes/lg.customer.js) and always act on the signed-in
 * customer's own Wishlist; the shared view is public (routes/lg.js) and never cached or indexed.
 */
import * as Wishlist from '../services/lg.wishlist.service.js';

function send(res, err, tag) {
  if (err.status && err.code) {
    const body = { error: err.code, message: err.message };
    if (err.wishlist) body.wishlist = err.wishlist;
    return res.status(err.status).json(body);
  }
  console.error(`[wishlist] ${tag} error`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

const noStore = (res) => res.set('Cache-Control', 'private, no-store');

export async function getMyWishlist(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.getWishlist(req.customer.customerId));
  } catch (err) { return send(res, err, 'get'); }
}

export async function postWish(req, res) {
  try {
    noStore(res);
    const result = await Wishlist.addWish(req.customer.customerId, { gift_id: req.body?.gift_id, replace_item_id: req.body?.replace_item_id ?? null });
    return res.status(result.status === 'added' ? 201 : 200).json(result);
  } catch (err) { return send(res, err, 'add'); }
}

export async function deleteWishItem(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.removeWishItem(req.customer.customerId, req.params.itemId));
  } catch (err) { return send(res, err, 'remove'); }
}

export async function deleteWishForGift(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.removeWishForGift(req.customer.customerId, req.params.giftId));
  } catch (err) { return send(res, err, 'remove-gift'); }
}

export async function deleteSourceLikeAndWishes(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.unlikeWithWishes(req.customer.customerId, req.params.giftId));
  } catch (err) { return send(res, err, 'unlike-both'); }
}

export async function postShare(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.activateShare(req.customer.customerId));
  } catch (err) { return send(res, err, 'share'); }
}

export async function deleteShare(req, res) {
  try {
    noStore(res);
    return res.json(await Wishlist.revokeShare(req.customer.customerId));
  } catch (err) { return send(res, err, 'revoke'); }
}

/** Public: no caching anywhere (a revoked link must stop at once), no indexing, no referrer leaking the token. */
export async function getSharedWishlist(req, res) {
  res.set('Cache-Control', 'no-store, max-age=0');
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.set('Referrer-Policy', 'no-referrer');
  try {
    return res.json(await Wishlist.getSharedWishlist(req.params.token));
  } catch (err) { return send(res, err, 'shared'); }
}
