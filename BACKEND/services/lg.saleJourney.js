/**
 * services/lg.saleJourney.js
 *
 * W02 Business Gift journey: turns the records of one sold Gift into the timeline and refund summary the merchant sees. Pure functions:
 * business.lg.sales.service.js does the reads. An event exists here only when a row or timestamp recorded it, so a Gift with gaps in its
 * history shows gaps. Nothing is inferred from another event: a purchase says nothing about delivery, and delivery nothing about opening.
 *
 * What each event rests on:
 *   purchased           payments.paid_at, else gift_instances.created_at (the row only exists after a paid webhook)
 *   issued              delivered_at, shown only when it is a moment of its own (a scheduled Gift). For an immediate Gift it is the purchase.
 *   delivery_sent       a `sent` gift_delivery_attempts row, or for a Gift without one the provider message id. The email provider accepted
 *                       the email, which is not delivery, so it has its own label.
 *   delivery_failed     a `failed` attempt row, a bounce recorded by the Resend webhook, or a status that says so (then without a time)
 *   delivered           Resend's `email.delivered` for the current or an earlier message (audit_events, written by resendWebhook.service.js)
 *   opened              revealed_at, set when the recipient first opens the link
 *   partially_redeemed / redeemed   successful gift_redemptions rows; rejected attempts never appear
 *   expired             the recorded date, once the Gift really is expired
 *   refund_*            gift_refund_attempts. Every attempt that reached the lock shows `refund_pending` at its start (Refund & Resend spec: every
 *                       initiation stays visible), then its outcome. `refunded` needs a completed attempt, and an attempt only completes on
 *                       Mollie's `refunded`; it carries the amount returned and the Gift service fee kept (when recorded, migration 246).
 *   resend_*            the business resend (audit_events gift_resend_started / gift_resent / gift_resend_failed, one resend_id each). The
 *                       send row of a resend is shown as the resend outcome, not as a second "Gift sent".
 *   refunded (legacy)   a Gift refunded before gift_refund_attempts existed has only refunded_at. It is marked provider_confirmed: false.
 */

import { AUDIT_ACTION } from '../constants/auditEvents.js';
import { REFUND_ATTEMPT_STATUS, REFUND_LOCK, VOUCHER_STATUS } from '../constants/voucher.js';

/** The part of a refund attempt's amount that is LocalGifts' fees (Gift service, video, payment costs), not the business's Gift value. */
export function feeCentsOf(attempt) {
  return (attempt?.service_fee_cents ?? 0) + (attempt?.video_fee_cents ?? 0) + (attempt?.payment_fee_cents ?? 0);
}

/** Two moments this close are one moment: an immediate Gift is issued in the same webhook call that records its purchase. */
const SAME_MOMENT_MS = 60 * 1000;

/** Order of events that carry the same timestamp, so a tie still reads in the order things happen. */
const TYPE_ORDER = [
  'purchased', 'issued', 'delivery_failed', 'delivery_sent', 'resend_started', 'resend_failed', 'resent', 'delivered', 'opened', 'partially_redeemed', 'redeemed', 'cancelled',
  'expired', 'refund_pending', 'refund_failed', 'refund_cancelled', 'partially_refunded', 'refunded',
];

const time = (iso) => (iso ? new Date(iso).getTime() : NaN);

function refundEvents(instance, refundAttempts, audit) {
  const events = [];
  const failures = audit.filter((a) => a.action === AUDIT_ACTION.REFUND_FAILED);
  let refundedTotal = 0;

  const chronological = [...refundAttempts].sort((a, b) => time(a.resolved_at ?? a.created_at) - time(b.resolved_at ?? b.created_at));
  for (const attempt of chronological) {
    const amount_cents = attempt.amount_cents;
    // A release without a person never reached Mollie (the Gift changed before the lock): nothing was started for the business.
    const started = !(attempt.status === REFUND_ATTEMPT_STATUS.RELEASED && !attempt.resolved_by);
    if (started) events.push({ key: `refund-start-${attempt.id}`, type: 'refund_pending', at: attempt.created_at, amount_cents });
    if (attempt.status === REFUND_ATTEMPT_STATUS.COMPLETED) {
      const giftPart = amount_cents - feeCentsOf(attempt);
      refundedTotal += giftPart;
      const type = refundedTotal >= instance.price_paid_cents ? 'refunded' : 'partially_refunded';
      const retained = attempt.retained_service_fee_cents;
      const retainedVideo = attempt.retained_video_fee_cents;
      events.push({
        key: `refund-${attempt.id}`, type, at: attempt.resolved_at, amount_cents, provider_confirmed: true,
        ...(retained != null ? { retained_service_fee_cents: retained } : {}),
        ...(retainedVideo ? { retained_video_fee_cents: retainedVideo } : {}),
      });
    } else if (attempt.status === REFUND_ATTEMPT_STATUS.RELEASED && attempt.resolved_by) {
      // A release without a person is housekeeping: nothing ever reached Mollie.
      events.push({ key: `refund-${attempt.id}`, type: 'refund_cancelled', at: attempt.resolved_at, amount_cents });
    }
    // A failed attempt keeps its one row across retries; each failure's own moment is in audit_events.
    const recorded = failures.filter((f) => f.metadata?.refund_attempt_id === attempt.id);
    for (const failure of recorded) {
      events.push({ key: `refund-failed-${failure.created_at}`, type: 'refund_failed', at: failure.created_at, amount_cents });
    }
    if (attempt.status === REFUND_ATTEMPT_STATUS.FAILED && recorded.length === 0) {
      events.push({ key: `refund-failed-${attempt.id}`, type: 'refund_failed', at: attempt.created_at, amount_cents });
    }
  }

  // Refunded before gift_refund_attempts existed: the recorded date and amount are all there is.
  const unaccounted = (instance.refunded_amount_cents ?? 0) - refundedTotal;
  if (unaccounted > 0 && instance.refunded_at) {
    const type = instance.status === 'refunded' ? 'refunded' : 'partially_refunded';
    events.push({ key: 'refund-legacy', type, at: instance.refunded_at, amount_cents: unaccounted, provider_confirmed: false });
  }
  return events;
}

const RESEND_EVENT = {
  [AUDIT_ACTION.GIFT_RESEND_STARTED]: 'resend_started',
  [AUDIT_ACTION.GIFT_RESENT]: 'resent',
  [AUDIT_ACTION.GIFT_RESEND_FAILED]: 'resend_failed',
};

/** The business resends: each start and its outcome once, whatever retries wrote. */
function resendEvents(audit) {
  const events = [];
  const seen = new Set();
  for (const row of audit) {
    const type = RESEND_EVENT[row.action];
    if (!type) continue;
    const key = `resend-${type}-${row.metadata?.resend_id ?? row.created_at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ key, type, at: row.created_at });
  }
  return events;
}

function deliveryEvents(instance, deliveryAttempts, audit) {
  const events = [];
  const resendSends = new Set(audit.filter((a) => RESEND_EVENT[a.action] && a.metadata?.delivery_attempt_id).map((a) => a.metadata.delivery_attempt_id));
  for (const attempt of deliveryAttempts) {
    if (resendSends.has(attempt.id)) continue;
    events.push({ key: `delivery-${attempt.id}`, type: attempt.status === 'failed' ? 'delivery_failed' : 'delivery_sent', at: attempt.created_at });
  }
  if (!deliveryAttempts.some((a) => a.status === 'sent') && instance.recipient_email_message_id && instance.delivered_at) {
    events.push({ key: 'delivery-provider', type: 'delivery_sent', at: instance.delivered_at });
  }

  // Resend can retry a webhook, so one message counts once.
  const seen = new Set();
  for (const row of audit) {
    const isDelivered = row.action === AUDIT_ACTION.GIFT_EMAIL_DELIVERED;
    if (!isDelivered && row.action !== AUDIT_ACTION.GIFT_EMAIL_FAILED) continue;
    const id = `${row.action}-${row.metadata?.message_id ?? row.created_at}`;
    if (seen.has(id)) continue;
    seen.add(id);
    events.push({ key: `email-${seen.size}`, type: isDelivered ? 'delivered' : 'delivery_failed', at: row.created_at });
  }

  if (instance.status === 'delivery_failed' && !events.some((e) => e.type === 'delivery_failed')) {
    events.push({ key: 'delivery-failed-status', type: 'delivery_failed', at: null });
  }
  return events;
}

/**
 * @param {object} args
 * @param {object} args.instance - gift_instances row (+ payment.paid_at)
 * @param {Array} args.redemptions - gift_redemptions rows, any result
 * @param {Array} args.deliveryAttempts - gift_delivery_attempts rows
 * @param {Array} args.refundAttempts - gift_refund_attempts rows
 * @param {Array} args.audit - audit_events rows for this Gift
 * @param {string} args.voucherStatus - resolved VOUCHER_STATUS, which also knows a date that passed before the expiry job ran
 * @returns {Array<{key: string, type: string, at: string|null, amount_cents?: number, balance_after_cents?: number, provider_confirmed?: boolean}>}
 *   oldest first; an event whose moment was never recorded comes last, with `at: null`
 */
export function buildSaleJourney({ instance, redemptions, deliveryAttempts, refundAttempts, audit, voucherStatus }) {
  const isValue = instance.type === 'value';
  const purchasedAt = instance.payment?.paid_at ?? instance.created_at;
  const events = [{ key: 'purchased', type: 'purchased', at: purchasedAt }];

  if (instance.delivered_at && Math.abs(time(instance.delivered_at) - time(purchasedAt)) > SAME_MOMENT_MS) {
    events.push({ key: 'issued', type: 'issued', at: instance.delivered_at });
  }
  events.push(...deliveryEvents(instance, deliveryAttempts, audit), ...resendEvents(audit));
  if (instance.revealed_at) events.push({ key: 'opened', type: 'opened', at: instance.revealed_at });

  for (const r of redemptions) {
    if (r.result !== 'success') continue;
    const partial = isValue && (r.balance_after_cents ?? 0) > 0;
    events.push({
      key: `redemption-${r.id}`,
      type: partial ? 'partially_redeemed' : 'redeemed',
      at: r.redeemed_at,
      // An Offer's ledger amount is not a spent amount (KNOWN_ISSUES #49).
      ...(isValue ? { amount_cents: r.amount_cents, balance_after_cents: r.balance_after_cents } : {}),
    });
  }

  if (instance.schedule_cancelled_at || instance.status === 'cancelled') {
    events.push({ key: 'cancelled', type: 'cancelled', at: instance.schedule_cancelled_at ?? null });
  }
  if (voucherStatus === VOUCHER_STATUS.EXPIRED && instance.expires_at) {
    events.push({ key: 'expired', type: 'expired', at: instance.expires_at });
  }
  events.push(...refundEvents(instance, refundAttempts, audit));

  const rank = (e) => TYPE_ORDER.indexOf(e.type);
  return events.sort((a, b) => {
    if (!a.at || !b.at) return (a.at ? 0 : 1) - (b.at ? 0 : 1) || rank(a) - rank(b);
    return time(a.at) - time(b.at) || rank(a) - rank(b);
  });
}

/**
 * The refund panel. An open attempt is what the merchant needs to act on, so it wins over an earlier partial refund.
 *
 * @returns {null|{state: 'pending'|'failed'|'completed'|'partial', amount_cents: number|null, at: string|null, reason: string|null, provider_confirmed: boolean}}
 */
export function summarizeRefund(instance, refundAttempts, audit) {
  const byNewest = [...refundAttempts].sort((a, b) => time(b.resolved_at ?? b.created_at) - time(a.resolved_at ?? a.created_at));

  if (instance.refund_lock) {
    const open = byNewest.find((a) => a.status === REFUND_ATTEMPT_STATUS.PENDING || a.status === REFUND_ATTEMPT_STATUS.FAILED);
    return {
      state: instance.refund_lock === REFUND_LOCK.FAILED ? 'failed' : 'pending',
      amount_cents: open?.amount_cents ?? null,
      at: open?.created_at ?? null,
      reason: open?.reason ?? null,
      provider_confirmed: false,
    };
  }

  const refunded = instance.refunded_amount_cents ?? 0;
  if (refunded <= 0) return null;
  const completed = byNewest.find((a) => a.status === REFUND_ATTEMPT_STATUS.COMPLETED);
  const issued = audit.filter((a) => a.action === AUDIT_ACTION.REFUND_ISSUED).sort((a, b) => time(b.created_at) - time(a.created_at))[0];
  // What went back to the buyer: the Gift value plus any Gift service fee returned with it (Refund & Resend spec).
  const feesReturned = refundAttempts.filter((a) => a.status === REFUND_ATTEMPT_STATUS.COMPLETED).reduce((sum, a) => sum + feeCentsOf(a), 0);
  return {
    state: instance.status === 'refunded' ? 'completed' : 'partial',
    amount_cents: refunded + feesReturned,
    ...(completed?.retained_service_fee_cents != null ? { retained_service_fee_cents: completed.retained_service_fee_cents } : {}),
    ...(completed?.retained_video_fee_cents ? { retained_video_fee_cents: completed.retained_video_fee_cents } : {}),
    at: completed?.resolved_at ?? instance.refunded_at ?? null,
    reason: completed?.reason ?? issued?.reason ?? null,
    provider_confirmed: !!completed,
  };
}

/** Redemption progress on its own, separate from delivery and refund. */
export function resolveRedemptionStatus(instance, redemptions) {
  const used = redemptions.some((r) => r.result === 'success');
  if (instance.status === 'redeemed') return 'redeemed';
  if (instance.status === 'partially_redeemed' || used) return instance.type === 'value' && (instance.balance_cents ?? 0) > 0 ? 'partially_redeemed' : 'redeemed';
  return 'not_redeemed';
}
