/**
 * controllers/customer.places.controller.js
 *
 * GET /api/customer/places?category=<slug> — auth-gated, customer-scoped.
 */

import * as CustomerPlacesService from '../services/customer.places.service.js';

export async function getCustomerPlaces(req, res) {
  try {
    const { customerId } = req.customer;
    const { category } = req.query;

    const items = await CustomerPlacesService.getCustomerPlaces(customerId, category || null);
    return res.status(200).json({ items, total_count: items.length });
  } catch (err) {
    console.error('[customer.places] getCustomerPlaces error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
