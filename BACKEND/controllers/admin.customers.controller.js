/**
 * controllers/admin.customers.controller.js
 *
 * Admin customer management — all routes require requireAdmin middleware.
 *
 * Endpoints:
 *   GET   /api/admin/customers        → listCustomers
 *   GET   /api/admin/customers/:id    → getCustomerDetail
 *   PATCH /api/admin/customers/:id/locale → updateLocale (client doc
 *     "LG - Review" point 4 — Admin must be able to view AND change a
 *     customer's primary language, not just view it)
 */

import { getAdminCustomers, getAdminCustomerById, updateCustomerLocale } from '../services/admin.customers.service.js';

// ─── GET /api/admin/customers ─────────────────────────────────────────────────

/**
 * Query params (all optional):
 *   search:        partial match on name or email
 *   min_referrals: int — only customers with total_referrals >= value
 *   page:          int (default 1)
 *   limit:         int (default 20, max 100)
 */
export async function listCustomers(req, res) {
  try {
    const { search, min_referrals, page = 1, limit = 20 } = req.query;

    const pageNum  = Math.max(1, parseInt(page, 10)  || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const minRef   = min_referrals !== undefined ? parseInt(min_referrals, 10) : undefined;

    if (min_referrals !== undefined && isNaN(minRef)) {
      return res.status(400).json({ error: 'min_referrals must be an integer' });
    }

    const result = await getAdminCustomers({
      search:        search || undefined,
      min_referrals: minRef,
      page:          pageNum,
      limit:         limitNum,
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.customers.controller] listCustomers error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/customers/:id ─────────────────────────────────────────────

export async function getCustomerDetail(req, res) {
  try {
    const { id } = req.params;

    const customer = await getAdminCustomerById(id);

    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    return res.status(200).json(customer);
  } catch (err) {
    console.error('[admin.customers.controller] getCustomerDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/admin/customers/:id/locale ────────────────────────────────────

export async function updateLocale(req, res) {
  try {
    const { id } = req.params;
    const { locale } = req.body || {};
    const result = await updateCustomerLocale(id, locale);
    return res.status(200).json(result);
  } catch (err) {
    if (err.code && err.status) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[admin.customers.controller] updateLocale error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
