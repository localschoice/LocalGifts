/**
 * 27 Nov 2026 (client item 2): an expired or cancelled voucher is shown in grey with its status readable, and offers no download.
 * "Cancelled" covers an instance cancelled by LocalGifts and a refunded one (the money went back); the label stays the real status.
 * The server stays the judge: every download asks it first (BACKEND services/lg.voucher.service.js voucherDownloadBlock).
 */

const USABLE_INSTANCE = ['active', 'delivered', 'partially_redeemed', 'scheduled', 'delivery_failed'];

/** From a card model (`@/lib/voucher/model`): 'expired' | 'cancelled' | 'refunded' | null. */
export function closedKindOfCard(card) {
  if (!card || card.preview) return null;
  if (card.status === 'EXPIRED') return 'expired';
  if (card.status === 'REFUNDED') return 'refunded';
  if (card.status === 'BLOCKED' && card.statusReason === 'cancelled') return 'cancelled';
  return null;
}

/** The voucher status label key: an instance cancelled by LocalGifts reads "Geannuleerd" / "Cancelled", not "Blocked". */
export function voucherStatusKey(card) {
  return closedKindOfCard(card) === 'cancelled' ? 'CANCELLED' : card.status;
}

/**
 * From a gift_instances row as the lists receive it: the raw status, plus a validity date that already passed while the nightly
 * expiry job has not run yet. A delivery the sender cancelled (schedule_cancelled_at) is not a cancelled voucher.
 */
export function closedKindOfInstance(item, now = Date.now()) {
  if (!item) return null;
  if (item.status === 'expired') return 'expired';
  if (item.status === 'cancelled') return 'cancelled';
  if (item.status === 'refunded') return 'refunded';
  if (USABLE_INSTANCE.includes(item.status) && item.expires_at && new Date(item.expires_at).getTime() < now) return 'expired';
  return null;
}

/** Download refusal codes from the server -> the voucher copy key of the message shown to the customer. */
export function downloadBlockedKey(code) {
  switch (code) {
    case 'voucher_expired': return 'voucher.download_blocked.expired';
    case 'voucher_cancelled': return 'voucher.download_blocked.cancelled';
    case 'voucher_refunded': return 'voucher.download_blocked.refunded';
    case 'voucher_redeemed': return 'voucher.download_blocked.redeemed';
    default: return 'voucher.download_blocked.unavailable';
  }
}
