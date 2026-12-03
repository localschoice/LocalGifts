/**
 * controllers/lg.invites.controller.js
 *
 * Invite V2 (1 Dec 2026). Owner routes sit behind requireCustomerAuth (routes/lg.customer.js) and always act on the signed-in customer's
 * own invitations; the guest routes (routes/lg.js) are public, rate limited, never cached and never indexed.
 */
import * as Invites from '../services/lg.invites.service.js';
import { enableInviteWishlist, revokeInviteWishlistLinks } from '../services/lg.inviteWishlist.service.js';
import { validateImageFile } from '../lib/imageValidation.js';
import { uploadLocationImage } from '../lib/storage.js';

function send(res, err, tag) {
  if (err.status && err.code) {
    const body = { error: err.code, message: err.message };
    if (err.reason) body.reason = err.reason;
    return res.status(err.status).json(body);
  }
  console.error(`[invites] ${tag} error`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

const noStore = (res) => res.set('Cache-Control', 'private, no-store');
const publicHeaders = (res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.set('Referrer-Policy', 'no-referrer');
};
const run = (tag, fn, { status = 200, isPublic = false } = {}) => async (req, res) => {
  try {
    if (isPublic) publicHeaders(res); else noStore(res);
    return res.status(status).json(await fn(req));
  } catch (err) { return send(res, err, tag); }
};
const me = (req) => req.customer.customerId;

// Format library (public: the moment picker also renders before sign-in)
export const getFormats = run('formats', async () => ({ formats: await Invites.listFormats() }), { isPublic: true });

// Organiser
export const listMine = run('list', (req) => Invites.listMyInvites(me(req)));
export const getMine = run('get', (req) => Invites.getMyInvite(me(req), req.params.id));
export const createMine = run('create', (req) => Invites.createInvite(me(req), req.body), { status: 201 });
export const updateMine = run('update', (req) => Invites.updateInvite(me(req), req.params.id, req.body));
export const cancelMine = run('cancel', (req) => Invites.cancelInvite(me(req), req.params.id));
export const correctResponse = run('correct', (req) => Invites.correctResponse(me(req), req.params.id, req.params.responseId, req.body));
export const deleteResponse = run('delete-response', (req) => Invites.deleteResponse(me(req), req.params.id, req.params.responseId));

export const enableWishlist = run('wishlist-on', async (req) => {
  const inv = (await Invites.getMyInvite(me(req), req.params.id));
  // V9 (3 Dec 2026): a Gift-linked invitation never offers the Wishlist.
  if (inv.kind === 'gift') throw Object.assign(new Error('The Wishlist is not available for an invitation that comes with a Gift'), { status: 409, code: 'wishlist_not_available' });
  await enableInviteWishlist({ id: inv.id, status: inv.status }, me(req), { consent: req.body?.consent === true });
  return Invites.getMyInvite(me(req), req.params.id);
});
export const disableWishlist = run('wishlist-off', async (req) => {
  const inv = await Invites.getMyInvite(me(req), req.params.id); // ownership check first
  await revokeInviteWishlistLinks(inv.id);
  return Invites.getMyInvite(me(req), req.params.id);
});

/** Own photo for the card front: the real bytes decide the type (JPEG / PNG / WebP), 5 MB, stored under invites/<customer>/. */
export async function uploadPhoto(req, res) {
  noStore(res);
  try {
    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.code, message: check.message });
    const url = await uploadLocationImage(Invites.photoFolder(me(req)), req.file.buffer, check.mimeType);
    return res.status(201).json({ url });
  } catch (err) { return send(res, err, 'photo'); }
}

// Guest
const editTokenOf = (req) => req.get('x-invite-response-token') ?? null;
export const getPublic = run('public', (req) => Invites.getPublicInvite(req.params.token), { isPublic: true });
export const getOwnResponse = run('own-response', (req) => Invites.getOwnResponse(req.params.token, editTokenOf(req)), { isPublic: true });
export const postResponse = run('respond', (req) => Invites.submitResponse(req.params.token, req.body), { status: 201, isPublic: true });
export const putOwnResponse = run('respond-edit', (req) => Invites.updateOwnResponse(req.params.token, editTokenOf(req), req.body), { isPublic: true });
