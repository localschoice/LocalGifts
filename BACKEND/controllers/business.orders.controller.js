/**
 * controllers/business.orders.controller.js
 *
 * Business OS order board — list/detail read, plus the accept/decline/
 * prep/fulfil status action. Mounted under /api/business (requirePartnerAuth),
 * matching every other Business OS resource in routes/business.js.
 */

import * as orderService from '../services/order.service.js';
import { isDeliveryOnlyOrders } from '../constants/teamPermissions.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error('[business.orders] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listOrders(req, res) {
  try {
    const { partnerId } = req.partner;
    const { locationId } = req.params;
    const { status } = req.query;

    const orders = await orderService.listOrdersForLocation(locationId, partnerId, { status, deliveryOnly: isDeliveryOnlyOrders(req.partner) });
    return res.status(200).json(orders);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getOrder(req, res) {
  try {
    const { partnerId } = req.partner;
    const { orderId } = req.params;

    const order = await orderService.getOrderForVendor(orderId, partnerId, { deliveryOnly: isDeliveryOnlyOrders(req.partner) });
    return res.status(200).json(order);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateOrderStatus(req, res) {
  try {
    const { partnerId } = req.partner;
    const { orderId } = req.params;
    const { status, table_number } = req.body;

    const order = await orderService.transitionOrderStatus(orderId, partnerId, status, {
      deliveryOnly: isDeliveryOnlyOrders(req.partner),
      tableNumber: table_number,
    });
    return res.status(200).json(order);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getFinance(req, res) {
  try {
    const { partnerId } = req.partner;
    const { locationId } = req.params;
    const { from, to } = req.query;

    const finance = await orderService.getFinanceSummaryForLocation(locationId, partnerId, { from, to });
    return res.status(200).json(finance);
  } catch (err) {
    return handleError(err, res);
  }
}
