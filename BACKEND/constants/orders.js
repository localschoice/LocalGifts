/**
 * constants/orders.js
 *
 * Status vocabulary for LC Order food orders (088_orders_schema.sql,
 * extended by 089_orders_status_lifecycle.sql, 105_dine_in_fulfilment.sql).
 *
 * awaiting_payment/placed/payment_failed only ever move via the Mollie
 * webhook (POST .../cart/checkout never sets status inline). Everything
 * from `accepted` onward moves via the Location's own status-update action
 * (PATCH /api/business/orders/:orderId/status) — see
 * order.service.js#transitionOrderStatus for the allowed transition graph.
 */

export const ORDER_STATUS = {
  AWAITING_PAYMENT: 'awaiting_payment',
  PLACED: 'placed',
  PAYMENT_FAILED: 'payment_failed',
  ACCEPTED: 'accepted',
  PREPARING: 'preparing',
  READY_FOR_PICKUP: 'ready_for_pickup',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  READY_FOR_DINE_IN: 'ready_for_dine_in',
  COMPLETED: 'completed',
  DECLINED: 'declined',
};

// Statuses with a live outgoing transition in order.service.js's
// ALLOWED_TRANSITIONS graph — i.e. still awaiting some action from the
// Location. Shared by the order board's default filter and the location
// deletion request flow (a location can't be removed while orders are
// still in flight — see location-deletion.service.js).
export const ACTIVE_ORDER_STATUSES = [
  ORDER_STATUS.PLACED,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY_FOR_PICKUP,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.READY_FOR_DINE_IN,
];
