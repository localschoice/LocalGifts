/**
 * constants/voucher.js
 *
 * LocalGifts Voucher Strategy 1.0 (Dynamic Gift Card Spec v1). The redeemable Value/Offer card, not the greeting cards
 * (CARD01-09, `gift_instances.card_*`), which stay a separate system.
 *
 * resolveVoucherTheme is the one colour rule, in integer euro cents (spec section 3). A new colour starts €5 below its denomination.
 * Mirrored by value in local-gifts/src/lib/voucher/theme.js (two separate deployables, no shared import);
 * __tests__/voucher.theme.test.js runs the same table against both files.
 */

export const VOUCHER_THEME = {
  GREEN: 'green',
  BLUE: 'blue',
  YELLOW: 'yellow',
  BURGUNDY: 'burgundy',
  IVORY: 'ivory',
};

export const VOUCHER_THEMES = Object.values(VOUCHER_THEME);

/** Never a resolver output: only for a pre-existing Offer with no verified t.w.v., which must not get a guessed colour. */
export const VOUCHER_THEME_NEUTRAL = 'neutral';

/**
 * @param {number} cents - Value: face value. Offer: verified t.w.v. Never the sale price, never the remaining balance.
 * @returns {string|null} a VOUCHER_THEME, or null for anything that is not a positive integer amount
 */
export function resolveVoucherTheme(cents) {
  if (!Number.isInteger(cents) || cents <= 0) return null;
  if (cents < 2000) return VOUCHER_THEME.GREEN;
  if (cents < 4500) return VOUCHER_THEME.BLUE;
  if (cents < 7000) return VOUCHER_THEME.YELLOW;
  if (cents < 9500) return VOUCHER_THEME.BURGUNDY;
  return VOUCHER_THEME.IVORY;
}

/** Spec section 6 statuses, derived from gift_instances.status + refund_lock; there is no parallel stored status. */
export const VOUCHER_STATUS = {
  ACTIVE: 'ACTIVE',
  PARTIALLY_REDEEMED: 'PARTIALLY_REDEEMED',
  REDEEMED: 'REDEEMED',
  EXPIRED: 'EXPIRED',
  BLOCKED: 'BLOCKED',
  REFUND_PENDING: 'REFUND_PENDING',
  REFUNDED: 'REFUNDED',
};

export const VOUCHER_STATUS_REASON = {
  ADMIN_BLOCKED: 'admin_blocked',
  CANCELLED: 'cancelled',
  REFUND_FAILED: 'refund_failed',
  CHARGEBACK: 'chargeback',
};

// CHARGEBACK (migration 211): the buyer's bank reversed the payment; set and cleared by services/lg.chargeback.service.js only.
export const REFUND_LOCK = { PENDING: 'pending', FAILED: 'failed', CHARGEBACK: 'chargeback' };

export const REFUND_ATTEMPT_STATUS = {
  PENDING: 'pending',
  FAILED: 'failed',
  COMPLETED: 'completed',
  RELEASED: 'released',
};

/**
 * Terminal outcomes win, then a refund lock (a failed refund shows as BLOCKED, never as usable again), then expiry, then an Admin block.
 *
 * @param {{status: string, expires_at?: string|null, refund_lock?: string|null}} instance
 * @param {{adminBlocked?: boolean, now?: Date}} [opts]
 * @returns {{status: string, reason: string|null}}
 */
export function resolveVoucherStatus(instance, { adminBlocked = false, now = new Date() } = {}) {
  const s = instance.status;
  if (s === 'refunded') return { status: VOUCHER_STATUS.REFUNDED, reason: null };
  if (s === 'cancelled') return { status: VOUCHER_STATUS.BLOCKED, reason: VOUCHER_STATUS_REASON.CANCELLED };
  if (s === 'redeemed') return { status: VOUCHER_STATUS.REDEEMED, reason: null };
  if (instance.refund_lock === REFUND_LOCK.PENDING) return { status: VOUCHER_STATUS.REFUND_PENDING, reason: null };
  if (instance.refund_lock === REFUND_LOCK.FAILED) return { status: VOUCHER_STATUS.BLOCKED, reason: VOUCHER_STATUS_REASON.REFUND_FAILED };
  if (instance.refund_lock === REFUND_LOCK.CHARGEBACK) return { status: VOUCHER_STATUS.BLOCKED, reason: VOUCHER_STATUS_REASON.CHARGEBACK };
  if (s === 'expired' || (instance.expires_at && new Date(instance.expires_at) < now)) return { status: VOUCHER_STATUS.EXPIRED, reason: null };
  if (adminBlocked) return { status: VOUCHER_STATUS.BLOCKED, reason: VOUCHER_STATUS_REASON.ADMIN_BLOCKED };
  if (s === 'partially_redeemed') return { status: VOUCHER_STATUS.PARTIALLY_REDEEMED, reason: null };
  return { status: VOUCHER_STATUS.ACTIVE, reason: null };
}

/**
 * Gift-code: 8 characters from a 32-symbol alphabet without 0/O/1/I, stored without the display hyphen.
 * 32 divides 256 exactly, so `byte & 31` has no modulo bias.
 */
export const GIFT_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const GIFT_CODE_LENGTH = 8;

/** Manual entry: ignore case, spaces and hyphens. Returns the canonical code, or null when it cannot be one. */
export function normalizeGiftCode(input) {
  if (typeof input !== 'string') return null;
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== GIFT_CODE_LENGTH) return null;
  for (const ch of code) if (!GIFT_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

export function formatGiftCode(code) {
  return code ? `${code.slice(0, 4)}-${code.slice(4)}` : null;
}

/** A redemption_token: 32 random bytes as base64url, always 43 characters. */
export function isRedemptionTokenShape(input) {
  return typeof input === 'string' && /^[A-Za-z0-9_-]{43}$/.test(input);
}

/** t.w.v. rules (spec section 3): a positive whole number of cents, and an Offer is never worth less than it sells for. */
export function validateReferenceValue(referenceValueCents, priceCents) {
  if (!Number.isInteger(referenceValueCents) || referenceValueCents <= 0) return 'Enter the value (t.w.v.) of your Offer in euros.';
  if (Number.isInteger(priceCents) && referenceValueCents < priceCents) return 'The value (t.w.v.) of an Offer cannot be lower than its selling price.';
  return null;
}

/** An Offer may only carry a colour and a t.w.v. line once Admin verified this exact value. */
export function isReferenceValueVerified(gift) {
  return gift?.type === 'offer' && !!gift.reference_value_verified_at && validateReferenceValue(gift.reference_value_cents, gift.price_cents) === null;
}
