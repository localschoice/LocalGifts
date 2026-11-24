/**
 * services/lg.deliveryStatus.js
 *
 * LocalGifts 1.0 brief, section 8: the delivery statuses a buyer / admin sees. Derived (never stored) from fields the system already keeps
 * truthfully, so there is one source of truth and no second state machine to drift:
 *
 *   ready_to_share               "Share it yourself": the link exists and nothing is claimed about sending it
 *   scheduled                    waiting for the chosen date and time
 *   sending                      delivered-mode email handed over but the email provider has not accepted it yet
 *   accepted_by_email_provider   the email provider accepted the message (a provider message id was recorded)
 *   delivery_failed              sending failed (recoverable: resend or correct the address, no new purchase)
 *   cancelled                    the buyer cancelled the scheduled delivery
 *   gift_opened                  the recipient opened the gift (`revealed_at`). "Sent" and "opened" are separate events: opened wins
 *                                only once it has actually happened.
 *   sent                         legacy only: delivered long ago, no provider confirmation was ever recorded (older gifts)
 *
 * `null` for a purchase for yourself (no delivery). Terminal money states (redeemed / expired / refunded) are NOT delivery statuses and keep
 * their own badges in the UI.
 */
export const DELIVERY_STATUS = {
  READY_TO_SHARE: 'ready_to_share',
  SCHEDULED: 'scheduled',
  SENDING: 'sending',
  ACCEPTED: 'accepted_by_email_provider',
  FAILED: 'delivery_failed',
  CANCELLED: 'cancelled',
  OPENED: 'gift_opened',
  SENT: 'sent',
};

/** An email handed over less than this long ago may simply not have its provider confirmation recorded yet. */
const SENDING_WINDOW_MS = 15 * 60 * 1000;

export function deriveDeliveryStatus(g, now = Date.now()) {
  if (!g || g.is_gift === false) return null;
  if (g.status === 'cancelled') return DELIVERY_STATUS.CANCELLED;
  if (g.status === 'scheduled') return g.schedule_cancelled_at ? DELIVERY_STATUS.CANCELLED : DELIVERY_STATUS.SCHEDULED;
  if (g.status === 'delivery_failed') return DELIVERY_STATUS.FAILED;
  if (g.status === 'refunded') return null;
  if (g.revealed_at) return DELIVERY_STATUS.OPENED;
  if (g.delivery_mode === 'share') return DELIVERY_STATUS.READY_TO_SHARE;
  if (g.recipient_email_message_id) return DELIVERY_STATUS.ACCEPTED;
  const sentAt = g.delivered_at ? Date.parse(g.delivered_at) : NaN;
  return Number.isFinite(sentAt) && now - sentAt < SENDING_WINDOW_MS ? DELIVERY_STATUS.SENDING : DELIVERY_STATUS.SENT;
}

/** Adds `delivery_status` and removes the provider message id (an internal reference the client never needs). */
export function withDeliveryStatus(row, now) {
  if (!row) return row;
  const { recipient_email_message_id, ...rest } = row;
  return { ...rest, delivery_status: deriveDeliveryStatus(row, now) };
}
