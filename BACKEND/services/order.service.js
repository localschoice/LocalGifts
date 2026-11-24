/**
 * services/order.service.js
 *
 * Data-layer operations for cart checkout → order creation, mirroring
 * checkout.service.js's pending-payment pattern (insert a placeholder
 * mollie_payment_id before the Mollie call, then update it with the real
 * id) but for LC Order food orders instead of passes.
 *
 * Exports:
 *   createPendingOrder()     — inserts an orders row before the Mollie call
 *   updateOrderMollieId()    — stores the real Mollie payment id after creation
 *   getOrderRow()            — fetch an order row by internal uuid (webhook)
 *   markOrderPlaced()        — order → placed, cart → converted (webhook 'paid')
 *   markOrderPaymentFailed() — order → payment_failed, cart left untouched
 *   getOrderForCustomer()    — customer-scoped order detail (GET /api/orders/:orderId)
 *   listOrdersForLocation()  — Business OS order board (GET /api/business/locations/:locationId/orders)
 *   getOrderForVendor()      — Business OS order detail (GET /api/business/orders/:orderId)
 *   transitionOrderStatus()  — Location accept/decline/prep/fulfil workflow
 *                              (also records a payout clawback via
 *                              payout.service.js if a declined order had
 *                              already been paid out — see 111_payout_clawbacks.sql)
 *   getFinanceSummaryForLocation() — Business OS Finance & Payouts page
 *   countActiveOrdersForLocation() — gates the Settings page's removal request
 */

import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { ORDER_STATUS, ACTIVE_ORDER_STATUSES } from '../constants/orders.js';
import { estimateProcessingFeeCents } from '../constants/payments.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { sendOrderDeclinedEmail } from '../lib/email.js';
import { recordClawback } from './payout.service.js';
import { recordValidActivity } from './engagement.service.js';
import { ACTIVITY_SOURCE } from '../constants/engagement.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

function parseJsonField(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function createPendingOrder({
  cartId,
  customerId,
  locationId,
  items,
  totals,
  fulfilment,
  contact,
  note,
  amountCents,
}) {
  const placeholder = `pending_${nanoid(16)}`;

  const { data, error } = await supabaseAdmin
    .from('orders')
    .insert({
      mollie_payment_id: placeholder,
      cart_id: cartId,
      customer_id: customerId,
      location_id: locationId,
      status: ORDER_STATUS.AWAITING_PAYMENT,
      items,
      totals,
      fulfilment,
      contact,
      note: note?.trim() || null,
      amount_cents: amountCents,
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

export async function updateOrderMollieId(orderId, molliePaymentId) {
  const { error } = await supabaseAdmin
    .from('orders')
    .update({ mollie_payment_id: molliePaymentId })
    .eq('id', orderId);

  if (error) throw error;
}

export async function getOrderRow(orderId) {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id, cart_id, status, customer_id, location_id')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Webhook 'paid': order → placed, and the source cart → converted so it
 * stops showing in GET /api/cart and GET /api/locations/:slug/cart (those
 * only ever look up carts with status='active').
 *
 * TEMP: cart-conversion step commented out during testing (per request) so
 * the same cart can be reused across repeated checkout runs instead of
 * needing a fresh one every time. Re-enable before shipping — right now a
 * placed order's cart stays 'active' and can be checked out again.
 */
export async function markOrderPlaced(orderId, cartId) {
  const now = new Date().toISOString();

  // amount_cents is needed to stamp processing_fee_cents/net_amount_cents
  // alongside the status flip — this is the one moment the payment is
  // actually confirmed, so it's the right place to record the money split
  // the Finance & Payouts page reads from later.
  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('orders')
    .select('amount_cents')
    .eq('id', orderId)
    .maybeSingle();
  if (fetchError) throw fetchError;

  const amountCents = existing?.amount_cents ?? 0;
  const processingFeeCents = estimateProcessingFeeCents(amountCents);

  const { error } = await supabaseAdmin
    .from('orders')
    .update({
      status: ORDER_STATUS.PLACED,
      paid_at: now,
      processed_at: now,
      processing_fee_cents: processingFeeCents,
      net_amount_cents: amountCents - processingFeeCents,
    })
    .eq('id', orderId);
  if (error) throw error;

  // Member x Location engagement engine (Module D) — this is the exact
  // moment payment is confirmed, same as the money-split stamp above.
  // Fire-and-forget: a glitch here never blocks the webhook response.
  recordOrderActivity(orderId, now).catch((err) =>
    console.error('[order] recordOrderActivity error (silent):', err.message)
  );

  // if (cartId) {
  //   const { error: cartError } = await supabaseAdmin
  //     .from('carts')
  //     .update({ status: 'converted' })
  //     .eq('id', cartId);
  //   if (cartError) throw cartError;
  // }
}

/**
 * Webhook 'failed'/'canceled'/'expired': order → payment_failed. The cart
 * is deliberately left untouched (still 'active') so the customer can retry.
 */
export async function markOrderPaymentFailed(orderId) {
  const { error } = await supabaseAdmin
    .from('orders')
    .update({ status: ORDER_STATUS.PAYMENT_FAILED, processed_at: new Date().toISOString() })
    .eq('id', orderId);

  if (error) throw error;
}

/**
 * Member x Location engagement engine (Module D) — records this paid order
 * as a valid 'order' activity event. Idempotent (recordValidActivity's
 * unique constraint on source+source_ref_id absorbs webhook retries).
 * Silent on error/missing customer — an anonymous or malformed order simply
 * never contributes to Rank/Engagement, same convention as
 * notifyOrderPlaced below.
 */
async function recordOrderActivity(orderId, occurredAt) {
  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .select('customer_id, location_id')
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!order?.customer_id || !order?.location_id) return;

  await recordValidActivity({
    customerId: order.customer_id,
    locationId: order.location_id,
    source: ACTIVITY_SOURCE.ORDER,
    sourceRefId: orderId,
    occurredAt,
  });
}

/**
 * Records a "payment complete, waiting for the business to confirm" activity
 * for the customer after a successful order webhook. Fire-and-forget — never
 * blocks the webhook response, silent on error (same convention as the
 * pass-purchase referral/linking notifications in webhook.service.js).
 */
export async function notifyOrderPlaced(orderId) {
  try {
    const { data: order, error } = await supabaseAdmin
      .from('orders')
      .select('customer_id, location_id')
      .eq('id', orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order?.customer_id) return;

    const { data: location } = await supabaseAdmin
      .from('locations')
      .select('name')
      .eq('id', order.location_id)
      .maybeSingle();

    await createActivity({
      customerId:  order.customer_id,
      type:        ACTIVITY_TYPE.ORDER_PAYMENT_COMPLETE,
      title:       'Payment complete',
      description: `${location?.name ?? 'Your order'} — waiting for the business to confirm your order`,
      metadata:    { order_id: orderId },
    });
  } catch (err) {
    console.error('[order] notifyOrderPlaced error (silent):', err.message);
  }
}

/**
 * Webhook 'paid' follow-up: if this is a dine-in order and the location has
 * auto-accept enabled, immediately advances it from `placed` to `accepted`
 * server-side — the vendor never has to tap Accept. Silent on error, same
 * fire-and-forget convention as notifyOrderPlaced — a glitch here never
 * blocks the webhook response, the order just sits at `placed` awaiting
 * manual acceptance instead.
 */
export async function maybeAutoAcceptDineInOrder(orderId) {
  try {
    const { data: order, error } = await supabaseAdmin
      .from('orders')
      .select('id, status, fulfilment, customer_id, location:locations(partner_id, name, dine_in_auto_accept_enabled)')
      .eq('id', orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order || order.status !== ORDER_STATUS.PLACED) return;

    const fulfilment = parseJsonField(order.fulfilment) ?? {};
    if (fulfilment.method !== 'dine_in' || !order.location?.dine_in_auto_accept_enabled) return;

    const { error: updateError } = await supabaseAdmin
      .from('orders')
      .update({ status: ORDER_STATUS.ACCEPTED })
      .eq('id', orderId);
    if (updateError) throw updateError;

    notifyOrderStatusChanged(order, ORDER_STATUS.ACCEPTED);
    console.log(`[order] Dine-in order auto-accepted | orderId=${orderId}`);
  } catch (err) {
    console.error('[order] maybeAutoAcceptDineInOrder error (silent):', err.message);
  }
}

// ---------- customer-facing detail ----------

/**
 * GET /api/orders/:orderId — 404s (via order_not_found) rather than 403 if
 * the order exists but belongs to a different customer, so as not to leak
 * order existence to a caller who merely guessed a valid uuid.
 */
export async function getOrderForCustomer(orderId, customerId) {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id, status, customer_id, items, totals, fulfilment, contact, note, table_number, created_at, paid_at, location:locations(name, slug)')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.customer_id !== customerId) {
    throw serviceError('order_not_found', 'Order not found', 404);
  }

  return {
    id: data.id,
    status: data.status,
    items: parseJsonField(data.items),
    totals: parseJsonField(data.totals),
    fulfilment: parseJsonField(data.fulfilment),
    contact: parseJsonField(data.contact),
    note: data.note,
    table_number: data.table_number ?? null,
    location: data.location ? { name: data.location.name, slug: data.location.slug } : null,
    created_at: data.created_at,
    paid_at: data.paid_at,
  };
}

// ---------- Business OS: order board ----------

/**
 * Statuses shown on the Business OS order board by default — the payment
 * lifecycle (awaiting_payment/payment_failed) and terminal states
 * (completed/declined) are excluded unless explicitly requested via
 * `status`, so the board only ever surfaces orders needing action.
 */
const ACTIVE_BOARD_STATUSES = ACTIVE_ORDER_STATUSES;

function mapOrderSummary(row) {
  const items = parseJsonField(row.items) ?? [];
  const totals = parseJsonField(row.totals) ?? {};
  const fulfilment = parseJsonField(row.fulfilment) ?? {};
  const contact = parseJsonField(row.contact) ?? {};

  return {
    id: row.id,
    status: row.status,
    customer_name: contact.name ?? null,
    fulfilment_method: fulfilment.method ?? null,
    slot_date: fulfilment.slot_date ?? null,
    slot_time: fulfilment.slot_time ?? null,
    // Dine-in only — null for pickup/delivery.
    party_size: fulfilment.party_size ?? null,
    table_number: row.table_number ?? null,
    item_count: items.reduce((sum, i) => sum + (i.quantity ?? 0), 0),
    total: totals.total ?? null,
    note: row.note,
    created_at: row.created_at,
    paid_at: row.paid_at,
  };
}

/**
 * GET /api/business/locations/:locationId/orders — the order board. `status`
 * accepts a comma-separated list to override the default active-only set
 * (e.g. `?status=completed,declined` for order history).
 */
export async function listOrdersForLocation(locationId, partnerId, { status, deliveryOnly = false } = {}) {
  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations')
    .select('id, partner_id')
    .eq('id', locationId)
    .maybeSingle();
  if (locationError) throw locationError;
  if (!location || location.partner_id !== partnerId) {
    throw serviceError('location_not_found', 'Location not found', 404);
  }

  const statuses = status
    ? status.split(',').map((s) => s.trim()).filter(Boolean)
    : ACTIVE_BOARD_STATUSES;

  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id, status, items, totals, fulfilment, contact, note, table_number, created_at, paid_at')
    .eq('location_id', locationId)
    .in('status', statuses)
    .order('paid_at', { ascending: true });
  if (error) throw error;

  const summaries = (data ?? []).map(mapOrderSummary);
  // A Staff member with only the delivery_staff template (no order_staff)
  // never sees a pickup/dine-in order on the board — see isDeliveryOnlyOrders.
  return deliveryOnly ? summaries.filter((o) => o.fulfilment_method === 'delivery') : summaries;
}

/**
 * GET /api/business/orders/:orderId — full detail for the Location's own
 * order-detail view. Ownership resolved via orders.location_id →
 * locations.partner_id, same check transitionOrderStatus uses.
 */
export async function getOrderForVendor(orderId, partnerId, { deliveryOnly = false } = {}) {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id, status, items, totals, fulfilment, contact, note, table_number, created_at, paid_at, location:locations(name, partner_id)')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.location?.partner_id !== partnerId) {
    throw serviceError('order_not_found', 'Order not found', 404);
  }
  // Same 404 (not 403) as the ownership check above — a delivery-only Staff
  // member guessing a pickup order's id gets no signal it exists at all.
  if (deliveryOnly && parseJsonField(data.fulfilment)?.method !== 'delivery') {
    throw serviceError('order_not_found', 'Order not found', 404);
  }

  return {
    id: data.id,
    status: data.status,
    items: parseJsonField(data.items),
    totals: parseJsonField(data.totals),
    fulfilment: parseJsonField(data.fulfilment),
    contact: parseJsonField(data.contact),
    note: data.note,
    table_number: data.table_number ?? null,
    location: { name: data.location.name },
    created_at: data.created_at,
    paid_at: data.paid_at,
  };
}

// ---------- Location accept/decline/prep/fulfil workflow ----------

/**
 * Allowed next statuses per current status. `ready_for_pickup`,
 * `out_for_delivery` and `ready_for_dine_in` are additionally gated on the
 * order's own fulfilment.method below — an order can only ever reach the
 * "ready" status matching its own channel.
 */
const ALLOWED_TRANSITIONS = {
  [ORDER_STATUS.PLACED]: [ORDER_STATUS.ACCEPTED, ORDER_STATUS.DECLINED],
  [ORDER_STATUS.ACCEPTED]: [ORDER_STATUS.PREPARING, ORDER_STATUS.DECLINED],
  [ORDER_STATUS.PREPARING]: [ORDER_STATUS.READY_FOR_PICKUP, ORDER_STATUS.OUT_FOR_DELIVERY, ORDER_STATUS.READY_FOR_DINE_IN],
  [ORDER_STATUS.READY_FOR_PICKUP]: [ORDER_STATUS.COMPLETED],
  [ORDER_STATUS.OUT_FOR_DELIVERY]: [ORDER_STATUS.COMPLETED],
  [ORDER_STATUS.READY_FOR_DINE_IN]: [ORDER_STATUS.COMPLETED],
};

/**
 * The Location's own accept/decline/prep/fulfil action on a placed order.
 * `declined` triggers a full Mollie refund of the order's original charge
 * — the refund call happens *before* the status is committed, so a failed
 * refund never leaves an order marked declined without the money actually
 * having moved (mirrors the insert → external call → update ordering used
 * everywhere else Mollie is involved, e.g. checkout.controller.js).
 *
 * `tableNumber` is dine-in only — free text the vendor enters (typically
 * alongside accepting the order) when the location has table numbers
 * enabled; it's a mutable field on `orders`, unlike the checkout-time
 * fulfilment snapshot, since it's assigned after the order already exists.
 */
export async function transitionOrderStatus(orderId, partnerId, targetStatus, { deliveryOnly = false, tableNumber } = {}) {
  if (!Object.values(ORDER_STATUS).includes(targetStatus)) {
    throw serviceError('invalid_status', `status must be one of: ${Object.values(ORDER_STATUS).join(', ')}`, 400);
  }

  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .select('id, status, customer_id, mollie_payment_id, amount_cents, fulfilment, contact, location:locations(partner_id, name)')
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!order) throw serviceError('order_not_found', 'Order not found', 404);
  if (order.location?.partner_id !== partnerId) {
    throw serviceError('order_not_found', 'Order not found', 404);
  }
  if (deliveryOnly && parseJsonField(order.fulfilment)?.method !== 'delivery') {
    throw serviceError('order_not_found', 'Order not found', 404);
  }

  const allowedNext = ALLOWED_TRANSITIONS[order.status] ?? [];
  if (!allowedNext.includes(targetStatus)) {
    throw serviceError('invalid_transition', `Cannot move an order from "${order.status}" to "${targetStatus}"`, 409);
  }

  const fulfilment = parseJsonField(order.fulfilment) ?? {};
  if (targetStatus === ORDER_STATUS.READY_FOR_PICKUP && fulfilment.method !== 'pickup') {
    throw serviceError('invalid_transition', 'ready_for_pickup only applies to pickup orders', 409);
  }
  if (targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY && fulfilment.method !== 'delivery') {
    throw serviceError('invalid_transition', 'out_for_delivery only applies to delivery orders', 409);
  }
  if (targetStatus === ORDER_STATUS.READY_FOR_DINE_IN && fulfilment.method !== 'dine_in') {
    throw serviceError('invalid_transition', 'ready_for_dine_in only applies to dine-in orders', 409);
  }

  if (targetStatus === ORDER_STATUS.DECLINED) {
    try {
      await mollieClient.paymentRefunds.create({
        paymentId: order.mollie_payment_id,
        amount: { currency: 'EUR', value: (order.amount_cents / 100).toFixed(2) },
      });
    } catch (mollieErr) {
      console.error('[order] Mollie refund failed:', mollieErr);
      throw serviceError('payment_provider_error', 'Refund could not be processed', 500);
    }
  }

  const updatePayload = { status: targetStatus };
  if (targetStatus === ORDER_STATUS.DECLINED) {
    updatePayload.refunded_amount_cents = order.amount_cents;
    updatePayload.refunded_at = new Date().toISOString();
  }
  const trimmedTableNumber = typeof tableNumber === 'string' ? tableNumber.trim() : '';
  if (trimmedTableNumber && fulfilment.method === 'dine_in') {
    updatePayload.table_number = trimmedTableNumber;
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('orders')
    .update(updatePayload)
    .eq('id', orderId)
    .select('id, status, table_number')
    .single();
  if (updateError) throw updateError;

  // Late-refund clawback: if this order had already been locked into a
  // payout batch (i.e. Admin already paid the vendor for it), record a
  // clawback so the next payout batch's payable amount is reduced by this
  // refund instead of silently overpaying the vendor. Synchronous and
  // allowed to throw — unlike the fire-and-forget notifications below, a
  // missed clawback is a real money-tracking bug, not a cosmetic miss.
  if (targetStatus === ORDER_STATUS.DECLINED) {
    await recordClawback(orderId, order.amount_cents);
  }

  notifyOrderStatusChanged(order, targetStatus);

  return updated;
}

/**
 * Fire-and-forget customer notification for every step of the Location's
 * accept/decline/prep/fulfil workflow.
 */
const STATUS_NOTIFICATIONS = {
  [ORDER_STATUS.ACCEPTED]: {
    type: ACTIVITY_TYPE.ORDER_ACCEPTED,
    title: 'Order accepted',
    description: 'The business has accepted your order and is getting it ready.',
  },
  [ORDER_STATUS.DECLINED]: {
    type: ACTIVITY_TYPE.ORDER_DECLINED,
    title: 'Order declined',
    description: 'The business declined your order — you have been fully refunded.',
  },
  [ORDER_STATUS.PREPARING]: {
    type: ACTIVITY_TYPE.ORDER_PREPARING,
    title: 'Order in progress',
    description: 'The business is preparing your order.',
  },
  [ORDER_STATUS.READY_FOR_PICKUP]: {
    type: ACTIVITY_TYPE.ORDER_READY_FOR_PICKUP,
    title: 'Ready for pickup',
    description: 'Your order is ready — you can pick it up now.',
  },
  [ORDER_STATUS.OUT_FOR_DELIVERY]: {
    type: ACTIVITY_TYPE.ORDER_OUT_FOR_DELIVERY,
    title: 'Out for delivery',
    description: 'Your order is on its way.',
  },
  [ORDER_STATUS.READY_FOR_DINE_IN]: {
    type: ACTIVITY_TYPE.ORDER_READY_FOR_DINE_IN,
    title: 'Ready to be served',
    description: 'Your order is ready and on its way to your table.',
  },
  [ORDER_STATUS.COMPLETED]: {
    type: ACTIVITY_TYPE.ORDER_COMPLETED,
    title: 'Order completed',
    description: 'Your order has been delivered/picked up. Enjoy!',
  },
};

async function notifyOrderStatusChanged(order, targetStatus) {
  try {
    const notification = STATUS_NOTIFICATIONS[targetStatus];
    if (!notification) return;

    if (order.customer_id) {
      await createActivity({
        customerId:  order.customer_id,
        type:        notification.type,
        title:       notification.title,
        description: notification.description,
        metadata:    { order_id: order.id },
      });
    }

    // Decline also gets an email — a refund landing quietly in someone's
    // account with no explanation reads as suspicious, so this confirms
    // what happened and that the money is already on its way back. Never
    // blocks the transition response — the refund itself already succeeded
    // by the time this runs (see transitionOrderStatus).
    if (targetStatus === ORDER_STATUS.DECLINED) {
      const contact = parseJsonField(order.contact) ?? {};
      if (contact.email) {
        sendOrderDeclinedEmail({
          to: contact.email,
          name: contact.name ?? 'there',
          locationName: order.location?.name ?? 'the business',
          refundAmount: order.amount_cents != null ? order.amount_cents / 100 : null,
        }).catch((err) => {
          console.error('[order] sendOrderDeclinedEmail error (silent):', err.message);
        });
      }
    }
  } catch (err) {
    console.error('[order] notifyOrderStatusChanged error (silent):', err.message);
  }
}

/**
 * Used by the Settings page's "Request removal" gate — a location can't be
 * deleted (or have its removal requested) while it still has orders a
 * customer is waiting on. See location-deletion.service.js.
 */
export async function countActiveOrdersForLocation(locationId) {
  const { count, error } = await supabaseAdmin
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', locationId)
    .in('status', ACTIVE_ORDER_STATUSES);
  if (error) throw error;
  return count ?? 0;
}

// ---------- Business OS: Finance & Payouts ----------

/**
 * GET /api/business/locations/:locationId/finance
 *
 * Summarizes an order's money movement for the Finance & Payouts page.
 * Only orders that actually reached a paid state (`paid_at IS NOT NULL`)
 * are considered — `awaiting_payment`/`payment_failed` orders never
 * charged the customer, so they carry no gross/cost/net figures.
 *
 * `from`/`to` (ISO date strings) filter on `paid_at`, inclusive.
 */
export async function getFinanceSummaryForLocation(locationId, partnerId, { from, to } = {}) {
  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations')
    .select('id, partner_id')
    .eq('id', locationId)
    .maybeSingle();
  if (locationError) throw locationError;
  if (!location || location.partner_id !== partnerId) {
    throw serviceError('location_not_found', 'Location not found', 404);
  }

  let query = supabaseAdmin
    .from('orders')
    .select(
      'id, status, amount_cents, processing_fee_cents, net_amount_cents, refunded_amount_cents, refunded_at, paid_at'
    )
    .eq('location_id', locationId)
    .not('paid_at', 'is', null)
    .order('paid_at', { ascending: false });

  if (from) query = query.gte('paid_at', from);
  if (to) query = query.lte('paid_at', to);

  const { data, error } = await query;
  if (error) throw error;

  const orders = data ?? [];

  let grossCents = 0;
  let refundedCents = 0;
  let processingFeeCents = 0;

  const transactions = [];
  const refunds = [];

  for (const row of orders) {
    const gross = row.amount_cents ?? 0;
    const fee = row.processing_fee_cents ?? 0;
    const net = row.net_amount_cents ?? gross - fee;
    const reference = `#LC-${row.id.slice(0, 8).toUpperCase()}`;

    grossCents += gross;
    processingFeeCents += fee;

    transactions.push({
      id: `${row.id}-order`,
      order_id: row.id,
      date: row.paid_at,
      reference,
      type: 'order',
      status: row.status,
      gross_cents: gross,
      cost_cents: fee,
      net_cents: net,
    });

    if (row.refunded_at) {
      const refundedAmount = row.refunded_amount_cents ?? 0;
      refundedCents += refundedAmount;

      const refundEntry = {
        id: `${row.id}-refund`,
        order_id: row.id,
        date: row.refunded_at,
        reference,
        type: 'refund',
        status: row.status,
        gross_cents: -refundedAmount,
        cost_cents: 0,
        net_cents: -refundedAmount,
      };
      transactions.push(refundEntry);
      refunds.push(refundEntry);
    }
  }

  transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
  refunds.sort((a, b) => new Date(b.date) - new Date(a.date));

  const netPayableCents = grossCents - refundedCents - processingFeeCents;

  return {
    summary: {
      gross_cents: grossCents,
      refunded_cents: refundedCents,
      processing_fee_cents: processingFeeCents,
      net_payable_cents: netPayableCents,
    },
    cost_structure: {
      commission_cents: 0,
      processing_fee_cents: processingFeeCents,
    },
    transactions,
    refunds,
  };
}
