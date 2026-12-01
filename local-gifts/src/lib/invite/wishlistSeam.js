/**
 * Invite V2 #3 (1 Dec 2026): the ONE place where Invite meets Likes & Wishlist V3.
 *   - An invitation never copies wishes: it holds its own revocable link (lg_invitation_wishlist_links) to the organiser's Wishlist.
 *   - The link token opens the existing V3 Shared Wishlist page (/wishlist/[token], SharedWishlistScreen) through the existing public
 *     endpoint GET /api/lg/wishlist-share/:token, which also resolves invitation tokens (layout, availability, privacy and purchase flow
 *     are V3's own).
 *   - Enabling = explicit consent (server: consent === true); disabling or cancelling the invitation revokes this link only; the organiser
 *     deactivating their Wishlist sharing revokes every invitation link; revoked tokens never revive.
 */
import { customerApiClient } from '@/services/customerApi';

const enc = encodeURIComponent;

/** Switch the invitation's Wishlist link on (consent required) - returns the updated owner invitation. */
export const enableInviteWishlist = (inviteId, consent) => customerApiClient.post(`/api/lg/me/invites/${enc(inviteId)}/wishlist`, { consent: consent === true });
/** Revoke the invitation's Wishlist link (only this invitation). */
export const disableInviteWishlist = (inviteId) => customerApiClient.delete(`/api/lg/me/invites/${enc(inviteId)}/wishlist`);
/** The V3 Shared Wishlist page for an invitation link token. */
export const sharedWishlistHref = (token) => `/wishlist/${encodeURIComponent(token)}`;
/** The organiser's own Wishlist (Favorites -> Wishlist tab, V3). */
export const OWN_WISHLIST_HREF = '/favorites/wishlist';
/** The organiser's first name for "Ontdek wat [naam] leuk vindt": the invitation's own sender line, first word. */
export const wishlistOwnerName = (senderName) => (typeof senderName === 'string' && senderName.trim() ? senderName.trim().split(/\s+/)[0].slice(0, 40) : null);
