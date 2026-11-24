/**
 * constants/paymentFees.js - processing-cost rule (06 Nov master pack, PC-01).
 *
 * LocalGifts covers the first EUR 0.50 of the payment provider's fee on every purchase. Only a positive excess is shown to the buyer as
 * "Extra betaalkosten / Extra payment costs", before they pay, and added to the total. Never an invented surcharge: the fees below are
 * the LocalGifts Mollie account's own prices, read from Mollie's Methods API (include=pricing) on 11 Nov 2026. Update this table when
 * Mollie's prices change.
 *
 * Cards (and Apple Pay / Google Pay, which Mollie prices as cards) cost EUR 0.25 + 1.8% up to 3.25% depending on the card's type and
 * origin, which is only known after payment. The buyer is charged on the LOWEST card rate (EU/domestic consumer card), so nobody is ever
 * charged more than the real fee; LocalGifts absorbs any difference. No method chosen (Mollie's own page decides) = no surcharge.
 * The surcharge is never part of what the business is owed (lg.webhook.service.js price_paid_cents stays the Gift price) and, like the
 * card and video fees, is not refunded.
 * The customer app mirrors computePaymentSurchargeCents in local-gifts/src/lib/paymentSurcharge.js.
 */
export const LG_COVERED_PAYMENT_FEE_CENTS = 50;

/** Fee per Mollie method id: fixed cents + percent of the amount. */
export const PAYMENT_METHOD_FEES = {
  ideal: { fixedCents: 32, percent: 0 },
  creditcard: { fixedCents: 25, percent: 1.8 },
  applepay: { fixedCents: 25, percent: 1.8 },
  googlepay: { fixedCents: 25, percent: 1.8 },
  bancontact: { fixedCents: 39, percent: 0 },
  paypal: { fixedCents: 10, percent: 0 },
  banktransfer: { fixedCents: 25, percent: 0 },
  kbc: { fixedCents: 25, percent: 0.9 },
  belfius: { fixedCents: 25, percent: 0.9 },
  eps: { fixedCents: 25, percent: 1.5 },
  paybybank: { fixedCents: 25, percent: 0.45 },
};

/** The provider fee for one payment, in cents (null = unknown method). */
export function paymentFeeCents(methodId, amountCents) {
  const fee = PAYMENT_METHOD_FEES[methodId];
  if (!fee || !Number.isInteger(amountCents) || amountCents <= 0) return null;
  return fee.fixedCents + Math.round((amountCents * fee.percent) / 100);
}

/** What the buyer pays on top: the fee above LocalGifts' EUR 0.50, never negative; 0 for no/unknown method. */
export function computePaymentSurchargeCents(methodId, amountCents) {
  const fee = paymentFeeCents(methodId, amountCents);
  if (fee == null) return 0;
  return Math.max(0, fee - LG_COVERED_PAYMENT_FEE_CENTS);
}
