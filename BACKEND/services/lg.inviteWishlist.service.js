/**
 * services/lg.inviteWishlist.service.js
 *
 * Invite V2 #3 (1 Dec 2026): an invitation can link to the organiser's existing Wishlist (Likes & Wishlist V3, migration 263) with
 * explicit consent. Each invitation gets ITS OWN revocable token (lg_invitation_wishlist_links, migration 264), resolved by the same public
 * endpoint and the same Shared Wishlist page as the global share (GET /api/lg/wishlist-share/:token, /wishlist/[token]):
 *   - enabling = consent: makes sure the organiser's Wishlist sharing is active (V3 activateShare) and creates a new invitation link
 *     tied to THAT share row (share_id).
 *   - disabling the integration or cancelling the invitation revokes only this invitation's link; the global share and other
 *     invitations keep working.
 *   - global deactivation = the organiser revokes their Wishlist share (V3 revokeShare): every invitation link points at the revoked share
 *     row and stops working at once. Sharing again creates a new share row, so old invitation links never revive; re-enabling on an
 *     invitation asks for consent again and creates a new token.
 *   - a revoked invitation link is frozen (database trigger) and never becomes active again.
 */
import { randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { activateShare } from './lg.wishlist.service.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const newToken = () => randomBytes(32).toString('base64url');

function serviceError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}
function isMissingSchema(error) {
  if (!error) return false;
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code)) return true;
  return /lg_(invitation|wishlist)/.test(error.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message ?? '');
}

async function activeLink(invitationId) {
  const { data, error } = await supabaseAdmin
    .from('lg_invitation_wishlist_links')
    .select('id, token, wishlist_id, share_id, consented_at, revoked_at')
    .eq('invitation_id', invitationId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return null;
    throw error;
  }
  return data ?? null;
}

async function shareIsActive(shareId) {
  const { data, error } = await supabaseAdmin.from('lg_wishlist_shares').select('id, revoked_at').eq('id', shareId).maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return false;
    throw error;
  }
  return !!data && !data.revoked_at;
}

/**
 * The invitation's Wishlist state: { enabled, active, token }. `enabled` = the organiser switched it on (an unrevoked link exists);
 * `active` = it works right now (the global share it depends on is still active). Owner view adds `globally_revoked` so the editor can
 * explain why it stopped working.
 */
export async function getInviteWishlistState(invitation, { publicView = false } = {}) {
  if (!invitation?.id || invitation.status === 'cancelled') return { enabled: false, active: false, token: null };
  const link = await activeLink(invitation.id);
  if (!link) return { enabled: false, active: false, token: null };
  const active = await shareIsActive(link.share_id);
  if (publicView) return { enabled: true, active, token: active ? link.token : null };
  return { enabled: true, active, token: active ? link.token : null, globally_revoked: !active };
}

/** Enable with explicit consent (the checkbox). Re-enabling after a revoke always creates a new token. */
export async function enableInviteWishlist(invitation, customerId, { consent } = {}) {
  if (consent !== true) throw serviceError(400, 'consent_required', 'Sharing your Wishlist needs your consent');
  if (invitation.status === 'cancelled') throw serviceError(409, 'invite_cancelled', 'This invitation was cancelled');
  const current = await activeLink(invitation.id);
  if (current && (await shareIsActive(current.share_id))) return { enabled: true, active: true, token: current.token };
  if (current) await revokeInviteWishlistLinks(invitation.id); // its share was revoked globally: a fresh consent gets a fresh link
  const share = await activateShare(customerId); // V3: the one active global share (created if none) = sharing is on
  const { data: shareRow, error: shareError } = await supabaseAdmin.from('lg_wishlist_shares').select('id, wishlist_id').eq('token', share.token).maybeSingle();
  if (shareError) throw shareError;
  if (!shareRow) throw serviceError(500, 'wishlist_share_missing', 'Could not link the Wishlist');
  const { data, error } = await supabaseAdmin
    .from('lg_invitation_wishlist_links')
    .insert({ invitation_id: invitation.id, wishlist_id: shareRow.wishlist_id, share_id: shareRow.id, token: newToken(), consented_at: new Date().toISOString() })
    .select('token')
    .single();
  if (error) {
    if (isMissingSchema(error)) throw serviceError(503, 'invites_unavailable', 'Invitations are not available yet');
    if (error.code === '23505') { // a double tap: the other request created the active link
      const raced = await activeLink(invitation.id);
      if (raced) return { enabled: true, active: true, token: raced.token };
    }
    throw error;
  }
  return { enabled: true, active: true, token: data.token };
}

/** Revoke this invitation's link(s). Never touches the global share or any other invitation. */
export async function revokeInviteWishlistLinks(invitationId) {
  const { error } = await supabaseAdmin
    .from('lg_invitation_wishlist_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('invitation_id', invitationId)
    .is('revoked_at', null);
  if (error && !isMissingSchema(error)) throw error;
  return { enabled: false, active: false, token: null };
}

/**
 * Public resolver used by the Shared Wishlist endpoint: an invitation token -> the Wishlist id, or null when the link is unknown,
 * revoked, its invitation is cancelled or the organiser's global share it depends on was revoked.
 */
export async function resolveInviteWishlistToken(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  const { data: link, error } = await supabaseAdmin
    .from('lg_invitation_wishlist_links')
    .select('invitation_id, wishlist_id, share_id, revoked_at')
    .eq('token', token)
    .maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return null;
    throw error;
  }
  if (!link || link.revoked_at) return null;
  if (!(await shareIsActive(link.share_id))) return null;
  const { data: inv, error: invError } = await supabaseAdmin.from('lg_invitations').select('id, status').eq('id', link.invitation_id).maybeSingle();
  if (invError) throw invError;
  if (!inv || inv.status === 'cancelled') return null;
  return link.wishlist_id;
}
