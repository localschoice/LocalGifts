/**
 * Gift Reveal V10 (client answer, 11 Nov 2026): My Gifts opens the Gift page directly; a received Gift from someone else also offers a
 * secondary "View Gift Reveal" link. The link carries the secret reveal token, so it is only ever built for the RECIPIENT of a real gift:
 * never for the buyer (Given view), never for a self-purchase, never without a token.
 *
 * @param {{is_gift?: boolean, buyer_profile_id?: string|null, recipient_profile_id?: string|null, secure_token?: string|null}|null} row
 * @param {string} customerId the requesting customer
 * @returns {string|null} '/gifts/reveal/<token>?replay=1' or null
 */
export function revealPathForViewer(row, customerId) {
  if (!row || !customerId || row.is_gift !== true || !row.secure_token) return null;
  if (row.recipient_profile_id !== customerId) return null;
  if (row.buyer_profile_id === customerId) return null; // the buyer is never shown the recipient's reveal link
  return `/gifts/reveal/${encodeURIComponent(row.secure_token)}?replay=1`;
}
