/**
 * lib/giftAmounts.js - one Value Gift with several amounts (client decision 11 Nov 2026, "Amounts per Gift").
 *
 * A multi-amount Value Gift is the existing flexible Value Gift (`is_flexible_value`) plus the amounts its business offers
 * (`gifts.enabled_value_cents`, migration 215), a subset of VALUE_GIFT_DENOMINATIONS_CENTS. The buyer picks one; the charge is that
 * amount + the Gift's `flexible_markup_cents`, and the issued voucher's value and colour follow the picked amount (lg.webhook.service.js).
 * A flexible Gift with no enabled amounts is the old hidden "Flexible Voucher" (Review 16 Oct #45) and stays off sale.
 * The customer app mirrors this in local-gifts/src/lib/giftAmounts.js.
 */
import { VALUE_GIFT_DENOMINATIONS_CENTS } from '../constants/localgifts.js';

export const isFlexibleValueGift = (gift) => !!gift && gift.type === 'value' && gift.is_flexible_value === true;

/** The amounts (face value, cents) a multi-amount Value Gift offers, ascending; [] for any other Gift. */
export function enabledValueCents(gift) {
  if (!isFlexibleValueGift(gift)) return [];
  const list = Array.isArray(gift.enabled_value_cents) ? gift.enabled_value_cents : [];
  return [...new Set(list.map(Number))].filter((v) => VALUE_GIFT_DENOMINATIONS_CENTS.includes(v)).sort((a, b) => a - b);
}

/** What the buyer pays for one amount. */
export const amountPriceCents = (gift, valueCents) => valueCents + (gift?.flexible_markup_cents ?? 0);

/** A flexible Value Gift without enabled amounts cannot be sold (and is not shown). */
export const hasNoSellableAmounts = (gift) => isFlexibleValueGift(gift) && enabledValueCents(gift).length === 0;

/**
 * Validates an `enabled_value_cents` input from a business or Admin edit.
 * @returns {{ ok: true, value: number[] } | { ok: false, error: 'amounts_required' | 'invalid_amount' }}
 */
export function parseEnabledValueCents(input) {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: 'amounts_required' };
  const nums = input.map(Number);
  if (nums.some((v) => !VALUE_GIFT_DENOMINATIONS_CENTS.includes(v))) return { ok: false, error: 'invalid_amount' };
  return { ok: true, value: [...new Set(nums)].sort((a, b) => a - b) };
}
