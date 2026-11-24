/**
 * constants/passes.js
 *
 * Pass type configuration — prices, durations, and display labels.
 * All pass-type-specific logic should reference this file.
 */

/** All valid pass type identifiers. */
export const VALID_PASS_TYPES = ['3days', '3weeks', '3months', '1year'];

/** Base prices in euro cents. Change here to update pricing across the entire app. */
export const PASS_PRICES_CENTS = {
  '3days':    300,
  '3weeks':   900,
  '3months': 2100,
  '1year':   7200,
};

/** Human-readable labels per pass type, used in emails and admin UI. */
export const PASS_TYPE_LABELS = {
  '3days':   '3 Days Pass',
  '3weeks':  '3 Weeks Pass',
  '3months': '3 Months Pass',
  '1year':   '1 Year Pass',
};

/**
 * Returns the base price in cents for a given pass type.
 * @param {string} passType
 * @returns {number} price in cents
 */
export function getBasePriceInCents(passType) {
  const price = PASS_PRICES_CENTS[passType];
  if (!price) throw new Error(`getBasePriceInCents: unknown pass_type "${passType}"`);
  return price;
}

/** Pass types billed monthly via a Mollie Subscription instead of one-off. */
export const SUBSCRIPTION_PASS_TYPES = ['1year'];

/**
 * Returns the monthly billing amount in cents for a subscription pass type.
 * @param {string} passType
 * @returns {number} price in cents
 */
export function getMonthlyBillingCents(passType) {
  return getBasePriceInCents(passType) / 12;
}
