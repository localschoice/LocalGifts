/**
 * Admin Orders (client review 2023-10-26, "keep payment status and
 * redemption status separate"): a gift_instances.status mixes three different
 * things - delivery (scheduled/delivered/delivery_failed), redemption
 * (partially_redeemed/redeemed/expired) and money (refunded/cancelled). Admin
 * sees them as two independent axes instead, derived here in one place:
 *
 *   payment_status:    paid | partially_refunded | refunded | pending | failed | cancelled | expired
 *   redemption_status: not_redeemed | partially_redeemed | fully_redeemed | expired
 *
 * Delivery stays its own, already-separate field (`delivery_status`).
 */

// Filterable payment states of an order (a gift instance exists only once its payment was
// processed, so unpaid/failed payments never appear in the Orders list - they live in
// the Attention tab).
export const PAYMENT_STATUS_FILTERS = ['paid', 'partially_refunded', 'refunded'];
export const REDEMPTION_STATUS_FILTERS = ['not_redeemed', 'partially_redeemed', 'fully_redeemed', 'expired'];

// Instance statuses that mean "nothing redeemed yet" (delivery/refund states excluded from redemption).
const NOT_REDEEMED_INSTANCE_STATUSES = ['active', 'scheduled', 'delivered', 'delivery_failed', 'refunded', 'cancelled'];

/** @param {{ refunded_amount_cents?: number|null, price_paid_cents?: number|null }} instance @param {{ status?: string }|null} payment */
export function derivePaymentStatus(instance, payment) {
  const refunded = instance?.refunded_amount_cents ?? 0;
  if (refunded > 0) {
    return refunded >= (instance.price_paid_cents ?? Infinity) ? 'refunded' : 'partially_refunded';
  }
  if (instance?.status === 'refunded' || payment?.status === 'refunded') return 'refunded';
  const s = payment?.status;
  if (!s) return 'paid'; // an instance only exists once its payment was processed
  return s === 'canceled' ? 'cancelled' : s;
}

export function deriveRedemptionStatus(instance) {
  switch (instance?.status) {
    case 'redeemed': return 'fully_redeemed';
    case 'partially_redeemed': return 'partially_redeemed';
    case 'expired': return 'expired';
    default: return 'not_redeemed';
  }
}

export function withOrderStatuses(instance) {
  return {
    ...instance,
    payment_status: derivePaymentStatus(instance, instance.payment),
    redemption_status: deriveRedemptionStatus(instance),
  };
}

/** Applies the redemption filter as a status IN (...) on a gift_instances query. */
export function applyRedemptionFilter(query, redemptionStatus) {
  switch (redemptionStatus) {
    case 'fully_redeemed': return query.eq('status', 'redeemed');
    case 'partially_redeemed': return query.eq('status', 'partially_redeemed');
    case 'expired': return query.eq('status', 'expired');
    case 'not_redeemed': return query.in('status', NOT_REDEEMED_INSTANCE_STATUSES);
    default: return query;
  }
}

/** Applies the payment filter to a gift_instances query. */
export function applyPaymentFilter(query, paymentStatus) {
  switch (paymentStatus) {
    case 'refunded': return query.eq('status', 'refunded');
    case 'partially_refunded': return query.neq('status', 'refunded').gt('refunded_amount_cents', 0);
    case 'paid': return query.neq('status', 'refunded').or('refunded_amount_cents.is.null,refunded_amount_cents.eq.0');
    default: return query;
  }
}
