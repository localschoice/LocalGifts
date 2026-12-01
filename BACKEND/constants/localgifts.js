/**
 * constants/localgifts.js
 *
 * Localgifts (LG) domain constants — gift types, categories, and status
 * enums. Mirrors constants/passes.js + constants/referral.js: all LG
 * enum/config values live here, nowhere else.
 */

/** The two Gift types supported in LG 1.0. */
export const GIFT_TYPES = ['value', 'offer'];

export const GIFT_TYPE = {
  VALUE: 'value',
  OFFER: 'offer',
};

/**
 * The fixed set of allowed `value_cents` denominations for a Value Gift, enforced backend-side (pre-launch 50-point check #15).
 * Voucher Strategy 1.0: €75 added, one per card colour. Keep in sync by VALUE with the Gift wizard's tile picker
 * (local-gifts .../gifts/create/details/page.js:VOUCHER_TIERS); two separate apps, no shared import.
 */
export const VALUE_GIFT_DENOMINATIONS_CENTS = [1000, 2500, 5000, 7500, 10000];

/**
 * UXUI pack §9/§11 ("Personalisation"/"Checkout") — a flat platform service
 * fee charged on every checkout, on top of the Gift's own price, plus an
 * optional fee when the buyer attaches a personal video message. Project
 * owner decision (2026-10-08): both are platform-only revenue — the
 * business's own payout/revenue is unaffected and stays exactly the Gift's
 * price, same as before this pack (see lg.checkout.service.js:
 * resolveGiftChargeAmountCents, still gift-only; these two fees are added
 * SEPARATELY, only for what Mollie actually charges the buyer).
 *
 * Kept here, not inline at each call site, specifically so the amount can
 * be changed in one place later without hunting through the checkout flow.
 */
// Client brief "Universal Purchase Flow" (23 Nov 2026), replacing the 22 Oct "Gift Card EUR 1.99, gifts to someone else only" rule:
// "Gift Service" EUR 1.99 on EVERY purchase (incl. unique QR code, digital Gift management & Gift Reveal), whether or not a Gift Reveal is
// used and whoever the Gift is for. No separate card / Reveal / guided fee. Optional "Gift Service - Video" +EUR 0.99, only with a real video.
export const LG_GIFT_SERVICE_FEE_CENTS = 199;
export const LG_VIDEO_FEE_CENTS = 99;
// The choice made in the one purchase popup (migration 236): guided = 2A occasion -> 2B card, editor = the existing Gift Editor,
// none = continue without Gift Reveal (no card, no message, no video).
export const LG_PERSONALISATION_MODE = Object.freeze({ GUIDED: 'guided', EDITOR: 'editor', NONE: 'none' });
export const LG_PERSONALISATION_MODES = Object.values(LG_PERSONALISATION_MODE);

/** A2: a review invitation follows a verified full redemption after this delay (no number in the brief: a judgment call, easy to change). */
export const REVIEW_INVITE_DELAY_HOURS = 24;
/** An invite that could not go out by then is dropped rather than arriving weeks after the visit. */
export const REVIEW_INVITE_MAX_AGE_DAYS = 14;

// #52 update (client, 15 Oct 2026): how a bought Gift reaches the recipient, and which card the buyer chose.
export const LG_DELIVERY_MODE = { NOW: 'now', SCHEDULED: 'scheduled', SHARE: 'share' }; // share = the buyer shares the Gift link themselves
export const LG_DELIVERY_MODES = Object.values(LG_DELIVERY_MODE);
// Client brief LocalGifts 1.0 section 6: the personal message on a Gift Card holds up to 500 characters (a Wrapped story keeps its own 280).
export const LG_CARD_MESSAGE_MAX = 500;
// Client brief LocalGifts 1.0 (21 Oct 2026): a delivery can be scheduled at most three months ahead of the day it is scheduled.
export const LG_MAX_SCHEDULE_MONTHS = 3;
/** True when `when` lies after the last allowed day (3 calendar months from `now`, to the end of that UTC day). */
export function isBeyondScheduleHorizon(when, now = new Date()) {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() + LG_MAX_SCHEDULE_MONTHS);
  if (limit.getUTCDate() !== now.getUTCDate()) limit.setUTCDate(0); // 30 Nov + 3 months: clamp to the end of February, not 2 March
  limit.setUTCHours(23, 59, 59, 999);
  return new Date(when) > limit;
}
// LocalGifts 1.0 section 8: a scheduled delivery stores its time zone. The buyer's picker works in Amsterdam time, so that is the default.
export const LG_DEFAULT_TIMEZONE = 'Europe/Amsterdam';
export function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}
export const LG_CARD_STYLE = { CLASSIC: 'classic', WRAPPED: 'wrapped' };
export const LG_CARD_STYLES = Object.values(LG_CARD_STYLE);
// Wrapped (Gift Wrapped 2.0) is built separately; until it ships, the server refuses it so no half-built experience can be bought.
export const isWrappedEnabled = () => process.env.LG_WRAPPED_ENABLED === 'true';

/** Discover page categories. */
export const GIFT_CATEGORIES = ['shops', 'eat_drink', 'experiences', 'services_care', 'groceries', 'services'];

export const GIFT_CATEGORY = {
  SHOPS:         'shops',
  EAT_DRINK:     'eat_drink',
  EXPERIENCES:   'experiences',
  SERVICES_CARE: 'services_care',
  GROCERIES:     'groceries',
  SERVICES:      'services',
};

/**
 * `main_categories.slug` (the real admin-managed taxonomy,
 * localhost:3002/admin/categories) → this legacy GIFT_CATEGORIES value.
 * Used server-side (business.lg.service.js:createGift/updateGift) to
 * auto-derive `gifts.category` from a location's own `main_category_id`
 * once a merchant is picking a SUBcategory instead of a main category —
 * the merchant never chooses this value directly anymore.
 */
export const MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY = {
  'shops':         GIFT_CATEGORY.SHOPS,
  'eat-drink':     GIFT_CATEGORY.EAT_DRINK,
  'experiences':   GIFT_CATEGORY.EXPERIENCES,
  'services-care': GIFT_CATEGORY.SERVICES_CARE,
};

/** `gifts.status` — the merchant-managed listing lifecycle. */
export const GIFT_STATUS = {
  DRAFT:     'draft',
  PUBLISHED: 'published',
  PAUSED:    'paused',
};

export const VALID_GIFT_STATUSES = Object.values(GIFT_STATUS);

/** `gift_instances.status` — the purchased-gift lifecycle (brief §11). */
export const GIFT_INSTANCE_STATUS = {
  ACTIVE:              'active',
  SCHEDULED:           'scheduled',
  DELIVERED:           'delivered',
  DELIVERY_FAILED:     'delivery_failed',
  PARTIALLY_REDEEMED:  'partially_redeemed',
  REDEEMED:            'redeemed',
  EXPIRED:             'expired',
  REFUNDED:            'refunded',
  CANCELLED:           'cancelled',
};

/** Terminal states — no further transition is possible once reached. */
export const GIFT_INSTANCE_TERMINAL_STATUSES = [
  GIFT_INSTANCE_STATUS.REDEEMED,
  GIFT_INSTANCE_STATUS.EXPIRED,
  GIFT_INSTANCE_STATUS.REFUNDED,
  GIFT_INSTANCE_STATUS.CANCELLED,
];

/**
 * Statuses eligible for a refund (Phase 3, TASK 7) — per spec §7.3's
 * table: a gift that has NOT yet been touched by redemption and is not
 * already in a terminal outcome state. `ACTIVE` is included for
 * completeness with the enum (matching rule 46's literal "status =
 * active" wording) even though nothing in this codebase currently ever
 * assigns it to a real row — the states this codebase actually uses for
 * "not yet redeemed" are SCHEDULED/DELIVERED/DELIVERY_FAILED.
 * DELIVERY_FAILED is included per §7.3's own explicit second table row
 * ("Delivery failed and unused" — allowed), which is a real, confirmed
 * divergence from rule 46's narrower "status = active" wording; §7.3's
 * table (the more specific, example-driven section) wins per this task's
 * own resolution guidance.
 *
 * Deliberately a SEPARATE concept from GIFT_INSTANCE_TERMINAL_STATUSES
 * (used for redemption eligibility, lg.scan.service.js) — do NOT add
 * PARTIALLY_REDEEMED to that list instead of using this one.
 * PARTIALLY_REDEEMED is correctly NOT "terminal" for redemption purposes
 * (a partially-redeemed Value gift must stay redeemable for its remaining
 * balance — computeLiveEligibility in lg.scan.service.js depends on this),
 * but per §7.3's "Partially redeemed Value | Any role | Blocked" row it
 * IS blocked for refund purposes. Conflating the two by widening the
 * shared terminal-statuses list would silently break live redemption of
 * partially-used gifts — confirmed by checking every call site of
 * GIFT_INSTANCE_TERMINAL_STATUSES before adding this separate constant
 * instead of modifying that one.
 */
export const REFUND_ELIGIBLE_STATUSES = [
  GIFT_INSTANCE_STATUS.ACTIVE,
  GIFT_INSTANCE_STATUS.SCHEDULED,
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
];

/**
 * Statuses that legitimately allow a delivery resend/correction (Phase 4,
 * TASK 12) — spec rule 39 ("keep the IssuedGift valid while delivery is
 * corrected") deliberately does NOT gate this to DELIVERY_FAILED only, the
 * assumption the previous `admin.lg.service.js:resendDelivery` made before
 * this task. Reasoned from what a merchant would genuinely need:
 *   - ACTIVE/SCHEDULED/DELIVERED/DELIVERY_FAILED: same "not yet fully used"
 *     set as REFUND_ELIGIBLE_STATUSES — a merchant should be able to fix a
 *     typo'd recipient address, or just resend the reveal email, any time
 *     before the gift has actually been spent.
 *   - PARTIALLY_REDEEMED: added on top of the refund-eligible set (a
 *     partially-redeemed Value gift is refund-BLOCKED per §7.3, but its
 *     recipient still holds real remaining balance and a real reveal link
 *     they may need re-sent to a corrected address — blocking correction
 *     here would strand that balance behind a lost/wrong email).
 * Deliberately excludes REDEEMED (fully spent, nothing left to deliver),
 * EXPIRED (no longer valid — correcting delivery wouldn't revive it),
 * REFUNDED/CANCELLED (terminal, nothing to deliver). A separate constant
 * from both GIFT_INSTANCE_TERMINAL_STATUSES and REFUND_ELIGIBLE_STATUSES,
 * per this file's own established precedent of not reusing one feature's
 * eligibility list for another's (see the comment above).
 */
export const DELIVERY_CORRECTABLE_STATUSES = [
  GIFT_INSTANCE_STATUS.ACTIVE,
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
];
// Review #6 (Scheduled sending): SCHEDULED was deliberately REMOVED from this
// list (ACTIVE stays: no real flow ever produces it). A scheduled gift is sent automatically at the
// buyer-selected time with no business/admin action, and "Resend" is
// recovery only — letting it run on a still-scheduled gift would send it
// immediately, overriding the buyer's chosen delivery time.

/**
 * TASK 28 — the CUSTOMER-facing Resend/Correct wrapper's own, deliberately
 * NARROWER eligibility set — investigated and decided, not a copy of
 * DELIVERY_CORRECTABLE_STATUSES above. Reasoned by re-reading
 * `correctDelivery()`'s own status-transition logic directly: calling it
 * on a still-SCHEDULED instance immediately SENDS the email now and flips
 * status to DELIVERED, bypassing `scheduled_at` entirely — a real,
 * intentional merchant/admin capability ("send it now instead of
 * waiting"), but wrong for a customer tapping what the spec's own table
 * scopes to "Paid Gift; recipient delivery exists" (§9) — nothing has
 * been delivered yet for a still-scheduled gift, so there is nothing to
 * "resend," and a customer must not be able to accidentally short-circuit
 * their own scheduled send this way. ACTIVE is excluded too — confirmed
 * by reading every write site (`lg.webhook.service.js:insertGiftInstance`
 * is the only place gift_instances.status is ever set at creation, and
 * only ever writes DELIVERED or SCHEDULED) that ACTIVE never legitimately
 * applies to an `is_gift: true` (Given) instance in the first place.
 * Net: DELIVERED (Resend, rule 36) + DELIVERY_FAILED (Correct, rule 38) +
 * PARTIALLY_REDEEMED (same "real remaining balance, may need a corrected
 * address" reasoning DELIVERY_CORRECTABLE_STATUSES's own comment already
 * gives) — SCHEDULED and ACTIVE deliberately dropped.
 */
export const CUSTOMER_RESEND_CORRECTABLE_STATUSES = [
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
];

/**
 * Statuses that count as "this purchased copy has been redeemed at least
 * once" (Phase 4, TASK 16 — the Gift Detail page's per-gift "Redeemed"
 * stat). Deliberately instance-level (how many purchased copies have been
 * used), not event-level (gift_redemptions rows, which also include
 * rejected attempts and would double-count a Value gift redeemed across
 * multiple visits) — matches how the "Sold" stat right next to it already
 * counts instances (quantity_sold), not events.
 */
export const GIFT_TEMPLATE_REDEEMED_STATUSES = [
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
  GIFT_INSTANCE_STATUS.REDEEMED,
];

/** `gift_redemptions.reject_reason` — why a redemption attempt was rejected. */
export const REDEMPTION_REJECT_REASON = {
  EXPIRED:            'expired',
  ALREADY_REDEEMED:   'already_redeemed',
  WRONG_LOCATION:     'wrong_location',
  OVER_BALANCE:       'over_balance',
  INVALID_STATUS:     'invalid_status',
  // Review #10 - an Admin set this Gift (or its business) to NOT_REDEEMABLE.
  NOT_REDEEMABLE:     'not_redeemable',
  // Pre-launch 50-point check #16 fix — real, confirmed bug: a scheduled
  // gift instance (delivery_mode='scheduled', not yet delivered to the
  // recipient) has `status='scheduled'` — not in GIFT_INSTANCE_TERMINAL_
  // STATUSES — and `expires_at=null` (its validity clock only starts once
  // actually delivered, see lg.webhook.service.js:insertGiftInstance).
  // `computeLiveEligibility` (lg.scan.service.js) fell through both of
  // those checks and returned 'redeemable' — confirmed live, a gift
  // scheduled 2 days in the future was successfully PARTIALLY REDEEMED at
  // a business's counter before ever being sent to its recipient.
  NOT_YET_DELIVERED: 'not_yet_delivered',
  // Voucher Strategy 1.0: a refund is in progress or failed; the Gift stays locked until that is resolved (lg.refund.service.js).
  REFUND_LOCKED: 'refund_locked',
  // #11 (1 Dec 2026): the staff screen confirmed against a balance that another redemption has changed meanwhile (a second device,
  // a re-sent confirmation without its idempotency key). Never deducts; staff check the Gift again and can redeem against the new balance.
  BALANCE_CHANGED: 'balance_changed',
};

/** `payments.product` discriminator used to branch webhook handling. */
export const PAYMENT_PRODUCT = {
  PASS:    'pass',
  LG_GIFT: 'lg_gift',
  LG_CARD: 'lg_card',
};

/**
 * Review-doc item 6 ("LG Card") — `lg_card_redemptions.reject_reason`. A
 * separate enum from REDEMPTION_REJECT_REASON above, not a reuse of it:
 * an LG Card has no owning location to be "wrong" about — the equivalent
 * rejection is the scanning location either not being LIVE, or not having
 * opted in via `locations.accepts_lg_card`.
 */
export const LG_CARD_REDEMPTION_REJECT_REASON = {
  EXPIRED:            'expired',
  ALREADY_REDEEMED:   'already_redeemed',
  OVER_BALANCE:       'over_balance',
  INVALID_STATUS:     'invalid_status',
  NOT_YET_DELIVERED:  'not_yet_delivered',
  NOT_ACCEPTED:       'not_accepted',       // location.accepts_lg_card = false
  LOCATION_NOT_LIVE:  'location_not_live',  // location.active = false
};

/**
 * Validates a gift template against LG 1.0's rules before it can move to
 * 'published'. Returns null when valid, or a human-readable error string.
 *
 * @param {object} gift - a `gifts` row (or the fields being published)
 * @returns {string|null}
 */
// Direct user bug fix — these were raw field-name-shaped debugging strings
// ("title_nl and title_en are required", "price_cents must be greater than
// 0") surfaced verbatim to merchants (this function's return value is shown
// as-is by both the merchant's own Gift publish flow and the onboarding
// "Submit for review" banner) — genuinely confusing, since a merchant has
// no reason to know this codebase's own column names. Reworded to describe
// the actual field on the Gift form, not the database column.
// W05 / client message: a Gift is valid for at least 24 months from issue/purchase, for both Value and Offer. Stored as days
// (`gifts.validity_days`, added to the delivery moment by computeGiftExpiry). 731, not 730: two calendar years contain a leap day
// about half the time, and 730 days would then end one day short of 24 months.
export const MIN_GIFT_VALIDITY_DAYS = 731;

// Client message: KVK number in Business Details. Exactly 8 digits (the database has the same CHECK, migration 201).
export const KVK_NUMBER_PATTERN = /^[0-9]{8}$/;

export function validateGiftForPublish(gift) {
  if (!gift.title_en || !gift.title_nl) return 'Add both an English and Dutch title for your Gift.';
  if (!gift.category || !GIFT_CATEGORIES.includes(gift.category)) return 'Choose a category for your Gift.';
  if (!gift.price_cents || gift.price_cents <= 0) return 'Set a price greater than €0 for your Gift.';
  if (gift.type === GIFT_TYPE.VALUE && (!gift.value_cents || gift.value_cents <= 0)) {
    return 'Set a value greater than €0 for your Gift.';
  }
  return null;
}
