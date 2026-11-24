/**
 * constants/referral.js
 *
 * All referral and pricing constants in one place.
 * Change values here — nowhere else — to update business rules.
 */

// ─── Customer (user) referral ─────────────────────────────────────────────────

/** Discount given to the buyer when they use a customer referral link (10%) */
export const USER_VISITOR_DISCOUNT_PCT = 0.10;

/** Credit earned by the referrer as a percentage of the original (pre-discount) amount (20%) */
export const USER_REFERRER_REWARD_PCT = 0.20;

// ─── Partner (vendor) referral ────────────────────────────────────────────────

/** Discount given to the buyer when they use a partner referral link (15%) */
export const VENDOR_VISITOR_DISCOUNT_PCT = 0.15;

/**
 * Reward percentage earned by the partner on the final paid amount, keyed by pass type.
 */
export const VENDOR_REWARD_PCT_BY_PASS_TYPE = {
  '3days':   0.25,
  '3weeks':  0.30,
  '3months': 0.40,
  '1year':   0.50,
};

// ─── Referrer type identifiers ────────────────────────────────────────────────

export const REFERRER_TYPE = {
  USER:   'user',
  VENDOR: 'vendor',
  NONE:   'none',
};

// ─── Reward statuses ──────────────────────────────────────────────────────────

export const REWARD_STATUS = {
  PENDING:  'Pending',
  APPROVED: 'Approved',
  PAID:     'Paid',
  INVALID:  'Invalid',
};
