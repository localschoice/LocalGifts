/**
 * controllers/admin.deal-usages.controller.js
 *
 * Handles GET /api/admin/deal-usages
 * Returns paginated benefit usage records for the admin review page.
 */

import { getAdminDealUsages } from '../services/admin.deal-usages.service.js';

export async function listDealUsages(req, res) {
  try {
    const {
      location_id,
      vendor_id,
      deal_type,
      date_from,
      date_to,
      page  = '1',
      limit = '20',
    } = req.query;

    const parsedPage  = Math.max(1, parseInt(page,  10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const payload = await getAdminDealUsages({
      location_id: location_id || undefined,
      vendor_id:   vendor_id   || undefined,
      deal_type:   deal_type   || undefined,
      date_from:   date_from   || undefined,
      date_to:     date_to     || undefined,
      page:        parsedPage,
      limit:       parsedLimit,
    });

    return res.status(200).json(payload);
  } catch (err) {
    console.error('[admin.deal-usages.controller] listDealUsages error:', err);
    return res.status(500).json({ error: 'Failed to fetch benefit usages' });
  }
}
