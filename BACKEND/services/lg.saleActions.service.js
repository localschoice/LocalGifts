/**
 * services/lg.saleActions.service.js
 *
 * Client spec 26 Nov 2026 "Refund & Resend | Business": the ONE place that decides whether a business can resend or refund a sold Gift,
 * why not, and what a refund returns. Sale Detail shows `actions` from here (enabled buttons, the reason under a disabled one, the
 * amounts in the confirmation) and the two POST endpoints call the same evaluation again before acting, so the page and the server can
 * never disagree.
 *
 * Status matrix (spec section 03):
 *   payment pending            resend no    refund no
 *   paid, not issued           resend no    refund yes*      (a scheduled Gift whose email has not gone out yet)
 *   issued, unused, in period  resend yes*  refund yes*
 *   issued, unused, after      resend yes*  refund no
 *   partially redeemed         resend yes*  refund no
 *   fully redeemed             no           no
 *   refund pending             no           no
 *   refunded/cancelled/expired no           no
 * Delivery or opening never changes eligibility.
 *
 * Refund period: from the successful purchase (payments.paid_at, else the Gift's created_at) in Europe/Amsterdam, through the end of the
 * 14th calendar day after the purchase day. When that day is a Saturday, Sunday or a recognised Dutch public holiday (Algemene
 * termijnenwet, plus Good Friday), the period runs to the end of the next working day.
 *
 * Refund amount (client answer 8, 30 Nov 2026, replaces spec section 04): every amount comes from the order as it was paid
 * (lg_checkout_intents), never a constant. Returned in full: the Gift value and the extra payment costs (no payment or cancellation fee is
 * charged). The Gift service fee is kept by LocalGifts only when the Gift Reveal was delivered; the paid video fee only when the video was
 * delivered with it (the Gift carries a video and the Reveal was delivered). Otherwise those fees are returned too. "Delivered" = the email
 * provider confirmed delivery of a Gift email for this Gift (Resend `email.delivered`, an audit_events row written by
 * resendWebhook.service.js), or the recipient opened the Gift (revealed_at, answer 9: opening confirms receipt, but is not required).
 * Sending alone is not delivery, and a sender's preview never sets revealed_at. A kept fee is LocalGifts' money, never the business's
 * (answer 7): only the Gift value counts toward gift_instances.refunded_amount_cents and the payouts.
 */

import { computeEasterSunday } from '../lib/holidayRules.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { REFUND_LOCK, VOUCHER_STATUS } from '../constants/voucher.js';

export const RESEND_COOLDOWN_MS = 5 * 60 * 1000;
export const REFUND_PERIOD_DAYS = 14;
const TIME_ZONE = 'Europe/Amsterdam';

/** Reason codes. The interface translates each one (local-gifts/src/lib/i18n/business/refundResend.js). */
export const SALE_ACTION_REASON = {
  PAYMENT_PENDING: 'payment_pending',
  NOT_ISSUED: 'not_issued',
  PERIOD_EXPIRED: 'period_expired',
  PARTIALLY_REDEEMED: 'partially_redeemed',
  REDEEMED: 'redeemed',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
  REFUND_PENDING: 'refund_pending',
  REFUND_FAILED: 'refund_failed',
  NO_CHANNEL: 'no_channel',
  COOLDOWN: 'cooldown',
  NOT_AUTHORISED: 'not_authorised',
  NO_PAYMENT: 'no_payment',
  OTHER: 'other',
};
const R = SALE_ACTION_REASON;

// ─── Refund period ──────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** Recognised Dutch public holidays of a year, as 'YYYY-MM-DD'. */
export function dutchPublicHolidays(year) {
  const easter = computeEasterSunday(year);
  const fromEaster = (days) => {
    const d = new Date(easter);
    d.setUTCDate(d.getUTCDate() + days);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  };
  // Koningsdag is 27 April, or the 26th when the 27th is a Sunday.
  const kingsDay = new Date(Date.UTC(year, 3, 27)).getUTCDay() === 0 ? 26 : 27;
  return new Set([
    ymd(year, 1, 1),
    fromEaster(-2), // Goede Vrijdag
    fromEaster(0), fromEaster(1), // Pasen
    ymd(year, 4, kingsDay),
    ymd(year, 5, 5), // Bevrijdingsdag
    fromEaster(39), // Hemelvaartsdag
    fromEaster(49), fromEaster(50), // Pinksteren
    ymd(year, 12, 25), ymd(year, 12, 26),
  ]);
}

/** The calendar date of an instant in Amsterdam, as { y, m, d }. */
function amsterdamDate(instant) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** Minutes Amsterdam is ahead of UTC at this instant (60 or 120). */
function amsterdamOffsetMinutes(instant) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(instant);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(instant.getTime() / 60000) * 60000) / 60000);
}

/** The UTC instant of 00:00 on this Amsterdam calendar date. */
function amsterdamMidnight(y, m, d) {
  let guess = Date.UTC(y, m - 1, d) - 60 * 60000;
  for (let i = 0; i < 2; i += 1) guess = Date.UTC(y, m - 1, d) - amsterdamOffsetMinutes(new Date(guess)) * 60000;
  return new Date(guess);
}

/**
 * The moment the standard refund period ends (exclusive): 00:00 Amsterdam after the last day.
 * @param {string|Date} purchasedAt
 * @returns {Date|null}
 */
export function refundDeadline(purchasedAt) {
  if (!purchasedAt) return null;
  const start = new Date(purchasedAt);
  if (Number.isNaN(start.getTime())) return null;
  const { y, m, d } = amsterdamDate(start);
  const last = new Date(Date.UTC(y, m - 1, d + REFUND_PERIOD_DAYS));
  const isClosed = (date) => {
    const day = date.getUTCDay();
    return day === 0 || day === 6 || dutchPublicHolidays(date.getUTCFullYear()).has(ymd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()));
  };
  while (isClosed(last)) last.setUTCDate(last.getUTCDate() + 1);
  return amsterdamMidnight(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate() + 1);
}

// ─── Gift Reveal delivery and the refund amount ─────────────────────────────

/** Confirmed delivery: the provider's delivered event for any Gift email of this Gift, or the Gift was opened. */
export function isRevealDelivered(instance, audit = []) {
  if (instance?.revealed_at) return true;
  return audit.some((row) => row.action === AUDIT_ACTION.GIFT_EMAIL_DELIVERED);
}

/**
 * What a standard refund returns, from the amounts stored at purchase. Never a constant: an order without a fee keeps none.
 *
 * @param {object} instance - price_paid_cents, refunded_amount_cents, video_message_url
 * @param {object|null} intent - lg_checkout_intents amounts (amount_cents, service_fee_cents, video_fee_cents, payment_fee_cents)
 * @param {boolean} revealDelivered
 */
export function computeRefundQuote(instance, intent, revealDelivered) {
  const giftValue = Math.max(0, (instance.price_paid_cents ?? 0) - (instance.refunded_amount_cents ?? 0));
  const serviceFee = Math.max(0, intent?.service_fee_cents ?? 0);
  const videoFee = Math.max(0, intent?.video_fee_cents ?? 0);
  const paymentFee = Math.max(0, intent?.payment_fee_cents ?? 0);
  const videoDelivered = revealDelivered && !!instance.video_message_url;
  const retainedService = revealDelivered ? serviceFee : 0;
  const retainedVideo = videoDelivered ? videoFee : 0;
  const serviceRefund = serviceFee - retainedService;
  const videoRefund = videoFee - retainedVideo;
  const paid = intent?.amount_cents ?? (instance.price_paid_cents ?? 0) + serviceFee + videoFee + paymentFee;
  // Never more than was paid (an earlier partial refund already took part of it).
  const refund = Math.max(0, Math.min(giftValue + serviceRefund + videoRefund + paymentFee, paid - retainedService - retainedVideo));
  return {
    paid_cents: paid,
    gift_value_cents: giftValue,
    gift_service_fee_cents: serviceFee,
    service_fee_refund_cents: serviceRefund,
    retained_gift_service_fee_cents: retainedService,
    video_fee_cents: videoFee,
    video_fee_refund_cents: videoRefund,
    retained_video_fee_cents: retainedVideo,
    payment_fee_cents: paymentFee,
    payment_fee_refund_cents: paymentFee,
    refund_cents: refund,
    reveal_delivered: revealDelivered,
    video_delivered: videoDelivered,
  };
}

// ─── The evaluation ─────────────────────────────────────────────────────────

const ISSUED_STATUSES = [GIFT_INSTANCE_STATUS.ACTIVE, GIFT_INSTANCE_STATUS.DELIVERED, GIFT_INSTANCE_STATUS.DELIVERY_FAILED, GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED];
const PENDING_PAYMENT = ['open', 'pending', 'authorized'];

/** Reasons that block both actions, in the order they win. */
function sharedBlock(instance, voucherStatus, usedAtAll) {
  if (instance.payment && PENDING_PAYMENT.includes(instance.payment.status)) return R.PAYMENT_PENDING;
  if (instance.status === GIFT_INSTANCE_STATUS.REFUNDED || voucherStatus === VOUCHER_STATUS.REFUNDED) return R.REFUNDED;
  if (instance.refund_lock === REFUND_LOCK.PENDING) return R.REFUND_PENDING;
  if (instance.refund_lock === REFUND_LOCK.FAILED) return R.REFUND_FAILED;
  if (instance.refund_lock) return R.OTHER; // a chargeback hold: Admin's case
  if (instance.status === GIFT_INSTANCE_STATUS.CANCELLED || instance.schedule_cancelled_at) return R.CANCELLED;
  if (instance.status === GIFT_INSTANCE_STATUS.REDEEMED || voucherStatus === VOUCHER_STATUS.REDEEMED) return R.REDEEMED;
  if (instance.status === GIFT_INSTANCE_STATUS.EXPIRED || voucherStatus === VOUCHER_STATUS.EXPIRED) return R.EXPIRED;
  if (voucherStatus === VOUCHER_STATUS.BLOCKED) return R.OTHER;
  // A Value Gift with nothing left is used up, whatever its status says.
  if (instance.type === 'value' && usedAtAll && (instance.balance_cents ?? 0) <= 0) return R.REDEEMED;
  return null;
}

/**
 * @param {object} args
 * @param {object} args.instance - gift_instances row with payment { status, mollie_payment_id, paid_at }
 * @param {string} args.voucherStatus - resolved VOUCHER_STATUS
 * @param {Array} args.redemptions - gift_redemptions rows (any result)
 * @param {Array} args.audit - audit_events rows of this Gift (GIFT_EMAIL_DELIVERED is read)
 * @param {object|null} args.intent - checkout amounts
 * @param {{role?: string, refundPermission?: boolean}} args.viewer
 * @param {string|null} args.lastResendAt - when the last business resend started
 * @param {Date} [args.now]
 */
export function evaluateSaleActions({ instance, voucherStatus, redemptions = [], audit = [], intent = null, viewer = {}, lastResendAt = null, now = new Date() }) {
  const usedAtAll = redemptions.some((r) => r.result === 'success') || instance.status === GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED;
  const shared = sharedBlock(instance, voucherStatus, usedAtAll);
  const mayResend = viewer.role === 'owner' || viewer.role === 'manager';
  const mayRefund = viewer.role === 'owner' || (viewer.role === 'manager' && !!viewer.refundPermission);

  const purchasedAt = instance.payment?.paid_at ?? instance.created_at ?? null;
  const deadline = refundDeadline(purchasedAt);
  const cooldownEnds = lastResendAt ? new Date(new Date(lastResendAt).getTime() + RESEND_COOLDOWN_MS) : null;

  let resend = shared;
  if (!resend && !ISSUED_STATUSES.includes(instance.status)) resend = R.NOT_ISSUED;
  if (!resend && (!instance.is_gift || !instance.recipient_email || instance.delivery_mode === 'share')) resend = R.NO_CHANNEL;
  if (!resend && !mayResend) resend = R.NOT_AUTHORISED;
  if (!resend && cooldownEnds && cooldownEnds > now) resend = R.COOLDOWN;

  let refund = shared;
  if (!refund && usedAtAll) refund = R.PARTIALLY_REDEEMED;
  if (!refund && !instance.payment?.mollie_payment_id) refund = R.NO_PAYMENT;
  if (!refund && (instance.refunded_amount_cents ?? 0) > 0) refund = R.OTHER; // an earlier partial refund: Admin's case
  if (!refund && (!deadline || now >= deadline)) refund = R.PERIOD_EXPIRED;
  if (!refund && !mayRefund) refund = R.NOT_AUTHORISED;

  return {
    can_resend: !resend,
    resend_unavailable: resend,
    resend_available_at: resend === R.COOLDOWN ? cooldownEnds.toISOString() : null,
    can_refund: !refund,
    refund_unavailable: refund,
    refund_deadline: deadline ? deadline.toISOString() : null,
    refund_quote: refund ? null : computeRefundQuote(instance, intent, isRevealDelivered(instance, audit)),
  };
}
