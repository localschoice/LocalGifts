/**
 * utils/referralCalculator.js
 *
 * Pure calculation functions for the referral reward system.
 * All inputs/outputs are in euros (numbers with up to 2 decimal places).
 * No side effects, no DB calls.
 */

import {
  USER_VISITOR_DISCOUNT_PCT,
  USER_REFERRER_REWARD_PCT,
  VENDOR_VISITOR_DISCOUNT_PCT,
  VENDOR_REWARD_PCT_BY_PASS_TYPE,
} from '../constants/referral.js';

/**
 * Rounds a euro amount to 2 decimal places (standard financial rounding).
 * @param {number} amount
 * @returns {number}
 */
function round2(amount) {
  return Math.round(amount * 100) / 100;
}

/**
 * Calculates pricing for a customer (user) referral purchase.
 *
 * @param {number} originalAmount - Pass price in euros before any discount
 * @returns {{
 *   originalAmount: number,
 *   discountAmount: number,
 *   finalAmount: number,
 *   referrerReward: number,
 *   visitorDiscountPct: number,
 *   referrerRewardPct: number,
 * }}
 */
export function calcUserReferral(originalAmount) {
  const discountAmount  = round2(originalAmount * USER_VISITOR_DISCOUNT_PCT);
  const finalAmount     = round2(originalAmount - discountAmount);
  const referrerReward  = round2(originalAmount * USER_REFERRER_REWARD_PCT);

  return {
    originalAmount,
    discountAmount,
    finalAmount,
    referrerReward,
    visitorDiscountPct:  USER_VISITOR_DISCOUNT_PCT,
    referrerRewardPct:   USER_REFERRER_REWARD_PCT,
  };
}

/**
 * Calculates pricing for a vendor (partner) referral purchase.
 *
 * @param {number} originalAmount - Pass price in euros before any discount
 * @param {string} passType       - e.g. '3days', '3weeks', '3months', '1year'
 * @returns {{
 *   originalAmount: number,
 *   discountAmount: number,
 *   finalAmount: number,
 *   vendorReward: number,
 *   visitorDiscountPct: number,
 *   vendorRewardPct: number,
 * }}
 */
export function calcVendorReferral(originalAmount, passType) {
  const vendorRewardPct = VENDOR_REWARD_PCT_BY_PASS_TYPE[passType];
  if (vendorRewardPct === undefined) {
    throw new Error(`calcVendorReferral: unknown pass_type "${passType}"`);
  }

  const discountAmount = round2(originalAmount * VENDOR_VISITOR_DISCOUNT_PCT);
  const finalAmount    = round2(originalAmount - discountAmount);
  const vendorReward   = round2(finalAmount * vendorRewardPct);

  return {
    originalAmount,
    discountAmount,
    finalAmount,
    vendorReward,
    visitorDiscountPct: VENDOR_VISITOR_DISCOUNT_PCT,
    vendorRewardPct,
  };
}

/**
 * Returns pricing with no referral applied (full price, no discount).
 *
 * @param {number} originalAmount
 * @returns {{ originalAmount: number, discountAmount: number, finalAmount: number }}
 */
export function calcNoReferral(originalAmount) {
  return {
    originalAmount,
    discountAmount: 0,
    finalAmount:    originalAmount,
  };
}
