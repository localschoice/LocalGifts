/**
 * controllers/customer.forYou.controller.js
 *
 * GET /api/customer/for-you — auth-gated, customer-scoped "For You" strip
 * (My LC Home tab).
 */

import { getForYou } from '../services/customer.forYou.service.js';

export async function getCustomerForYou(req, res) {
  try {
    const { customerId } = req.customer;
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const { locale = 'nl' } = req.query;

    const items = await getForYou(customerId, { limit, locale });
    return res.status(200).json({ items, total_count: items.length });
  } catch (err) {
    console.error('[customer.forYou] getCustomerForYou error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
