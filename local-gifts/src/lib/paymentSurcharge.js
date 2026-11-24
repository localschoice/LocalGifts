/**
 * PC-01 (06 Nov master pack) - the buyer's "Extra betaalkosten": the provider fee above the EUR 0.50 LocalGifts covers, for the method the
 * buyer picked. Mirrors BACKEND/constants/paymentFees.js; the fee per method comes from the backend (GET /api/lg/checkout/payment-methods)
 * and the backend recomputes the real amount at the pay step, so this is display only.
 */
export function paymentSurchargeCents(method, amountCents, coveredCents = 50) {
  const fee = method?.fee;
  if (!fee || !Number.isInteger(amountCents) || amountCents <= 0) return 0;
  const total = fee.fixedCents + Math.round((amountCents * fee.percent) / 100);
  return Math.max(0, total - coveredCents);
}
