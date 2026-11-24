/**
 * constants/payments.js
 *
 * Payment-processing cost estimate for LC Order food orders, used to stamp
 * `orders.processing_fee_cents` / `orders.net_amount_cents` the moment a
 * payment is confirmed (order.service.js#markOrderPlaced).
 *
 * Mollie doesn't return the real per-transaction fee on the payment webhook
 * payload — that requires a separate settlements API call per payment,
 * which isn't wired up here. This flat rate is a stand-in for the Finance &
 * Payouts page's "Payment processing costs" figure until real settlement
 * data is integrated; tune it to match the account's actual blended Mollie
 * rate (iDEAL/cards/etc.) or replace this with a real settlements lookup.
 */

// ~2% blended estimate across payment methods (iDEAL, cards, …).
export const PAYMENT_PROCESSING_FEE_RATE = 0.02;

export function estimateProcessingFeeCents(amountCents) {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return 0;
  return Math.round(amountCents * PAYMENT_PROCESSING_FEE_RATE);
}
