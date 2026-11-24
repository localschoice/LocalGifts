/**
 * controllers/order.controller.js
 *
 * Customer-facing order detail (mounted under /api/orders in app.js).
 * Auth required — powers the order-tracking page.
 */

import * as orderService from '../services/order.service.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error('[order] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function getOrder(req, res) {
  try {
    const { customerId } = req.customer;
    const { orderId } = req.params;

    const order = await orderService.getOrderForCustomer(orderId, customerId);
    return res.status(200).json(order);
  } catch (err) {
    return handleError(err, res);
  }
}
