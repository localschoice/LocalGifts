/**
 * controllers/cart.controller.js
 *
 * Cart CRUD + benefit selection (mounted under /api/locations/:slug/cart
 * in routes/locations.js). All routes require requireCustomerAuth
 * (populates req.customer).
 */

import * as cartService from '../services/cart.service.js';
import * as locationsService from '../services/locations.service.js';
import * as orderService from '../services/order.service.js';
import mollieClient from '../lib/mollie.js';

async function resolveLocation(req, res) {
  const { slug } = req.params;
  const location = await locationsService.getLocationBySlug(slug);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

function handleError(err, res) {
  if (err.code && err.status) {
    // `items` is only ever set by prepareCheckout's items_not_available_for_method
    // guard — passed through so the frontend can name the offending items
    // without a second round trip, same shape as the client-side check it
    // already runs off the cart's own item list.
    return res.status(err.status).json({ error: err.code, message: err.message, ...(err.items ? { items: err.items } : {}) });
  }
  console.error('[cart] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listCarts(req, res) {
  try {
    const { customerId } = req.customer;
    const summary = await cartService.listActiveCartsSummary(customerId);
    return res.status(200).json(summary);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getCart(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;

    const cart = await cartService.getCart(customerId, location.id, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function addItem(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;
    const { offer_id, quantity, selected_options, note } = req.body;

    const cart = await cartService.addItem(customerId, location.id, { offer_id, quantity, selected_options, note }, locale);
    return res.status(201).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateItem(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { itemId } = req.params;
    const { locale = 'nl' } = req.query;
    const { quantity, selected_options, note } = req.body;

    const cart = await cartService.updateItem(customerId, location.id, itemId, { quantity, selected_options, note }, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function removeItem(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { itemId } = req.params;
    const { locale = 'nl' } = req.query;

    const cart = await cartService.removeItem(customerId, location.id, itemId, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function clearCart(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;

    const cart = await cartService.clearCart(customerId, location.id, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function setFulfilment(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;
    const { method, address, lat, lng, postcode, slot_date, slot_time, party_size } = req.body;

    const cart = await cartService.setFulfilment(customerId, location.id, { method, address, lat, lng, postcode, slot_date, slot_time, party_size }, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function setContact(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;
    const { name, phone, email } = req.body;

    const cart = await cartService.setContact(customerId, location.id, { name, phone, email }, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function checkout(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;
    const { note } = req.body;

    const { cart, details } = await cartService.prepareCheckout(customerId, location.id, locale);
    const amountValue = details.totals.total.toFixed(2);

    const orderId = await orderService.createPendingOrder({
      cartId: cart.id,
      customerId,
      locationId: location.id,
      items: details.items,
      totals: details.totals,
      fulfilment: details.fulfilment,
      contact: details.contact,
      note,
      amountCents: Math.round(details.totals.total * 100),
    });

    let molliePayment;
    try {
      molliePayment = await mollieClient.payments.create({
        amount: { currency: 'EUR', value: amountValue },
        description: `Order #${orderId} — ${location.name}`,
        redirectUrl: `${process.env.FRONTEND_URL}/orders/${orderId}/track`,
        webhookUrl: `${process.env.WEBHOOK_URL}/api/webhook/mollie`,
        metadata: { orderId, kind: 'order' },
      });
    } catch (mollieErr) {
      console.error('[cart] Mollie payment creation failed:', mollieErr);
      return res.status(500).json({ error: 'payment_provider_error' });
    }

    await orderService.updateOrderMollieId(orderId, molliePayment.id);

    const checkoutUrl = molliePayment._links.checkout?.href;
    if (!checkoutUrl) {
      console.error('[cart] Mollie returned no checkout URL:', molliePayment);
      return res.status(500).json({ error: 'payment_provider_error' });
    }

    return res.status(200).json({ checkoutUrl });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function setBenefit(req, res) {
  try {
    const location = await resolveLocation(req, res);
    if (!location) return;

    const { customerId } = req.customer;
    const { locale = 'nl' } = req.query;
    const { deal_id = null } = req.body;

    const cart = await cartService.setBenefit(customerId, location.id, deal_id, locale);
    return res.status(200).json(cart);
  } catch (err) {
    return handleError(err, res);
  }
}
