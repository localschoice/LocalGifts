/**
 * Review #38 (+#45/#49) - ONE place that decides which amounts a Value Gift offers and which one is preselected, so every
 * entry point (Home, Discover, Store, Favorites, Give) and Gift Detail agree.
 *
 *  - A flexible Value Gift offers the fixed voucher amounts; the amount shown on the card ("From €X") is the one that
 *    opens preselected on Gift Detail, and carries to checkout as ?amount= (the backend re-validates it).
 *  - A fixed Value Gift has exactly one valid amount (its own) - shown preselected, nothing to change.
 */
import { VALUE_GIFT_DENOMINATIONS_CENTS } from '@/lib/constants/gifts';

export const isFlexibleValueGift = (gift) => !!gift && gift.type === 'value' && !!gift.is_flexible_value;

/**
 * Client decision 11 Nov 2026 - one Value Gift, several amounts: a flexible Gift offers only the amounts its business enabled
 * (`enabled_value_cents`, ascending). Mirrors BACKEND/lib/giftAmounts.js.
 */
export function enabledAmountsCents(gift) {
  if (!isFlexibleValueGift(gift)) return [];
  const list = Array.isArray(gift.enabled_value_cents) ? gift.enabled_value_cents : [];
  return [...new Set(list.map(Number))].filter((v) => VALUE_GIFT_DENOMINATIONS_CENTS.includes(v)).sort((a, b) => a - b);
}

export function validAmountsCents(gift) {
  if (!gift || gift.type !== 'value') return [];
  if (gift.is_flexible_value) return enabledAmountsCents(gift);
  return typeof gift.price_cents === 'number' ? [gift.price_cents] : [];
}

/**
 * The price a card shows: a fixed price, or for a multi-amount Value Gift the range of what the buyer can pay ("€25 – €75", amount +
 * markup). One enabled amount shows just that price. `format` = the app's euro formatter.
 */
export function cardPriceLabel(gift, format) {
  if (!isFlexibleValueGift(gift)) return format(gift?.price_cents ?? 0);
  const markup = gift.flexible_markup_cents ?? 0;
  const amounts = enabledAmountsCents(gift);
  if (amounts.length === 0) return format((gift.price_cents ?? 0) + markup);
  const lo = amounts[0] + markup;
  const hi = amounts[amounts.length - 1] + markup;
  return lo === hi ? format(lo) : `${format(lo)} – ${format(hi)}`;
}

/** The amount a card advertises: the lowest valid amount (the "From €X" a flexible Gift shows). */
export function defaultAmountCents(gift) {
  const valid = validAmountsCents(gift);
  if (!valid.length) return null;
  return valid.includes(gift.price_cents) ? gift.price_cents : valid[0];
}

/** An amount from a URL/param is only honoured when it is one of the Gift's valid amounts. */
export function resolveAmountCents(gift, requested) {
  const n = Number(requested);
  return Number.isFinite(n) && validAmountsCents(gift).includes(n) ? n : defaultAmountCents(gift);
}

/**
 * Link every Gift card/row uses, so the clicked amount is preselected on Gift Detail. A Give result carries `matched_value_cents` (the
 * amount that fits the budget), which opens preselected instead of the lowest one.
 */
export function giftDetailHref(gift, id = gift?.id) {
  const base = `/gift/${id}`;
  if (!isFlexibleValueGift(gift)) return base;
  const matched = Number(gift.matched_value_cents);
  const amount = validAmountsCents(gift).includes(matched) ? matched : defaultAmountCents(gift);
  return amount == null ? base : `${base}?amount=${amount}`;
}
