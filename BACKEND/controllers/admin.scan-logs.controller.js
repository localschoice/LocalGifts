/**
 * controllers/admin.scan-logs.controller.js
 *
 * Handles GET /api/admin/scan-logs
 * Returns paginated scan activity for the admin review page.
 */

import { getAdminScanLogs } from '../services/admin.scan-logs.service.js';

/**
 * GET /api/admin/scan-logs
 *
 * Query params:
 *   result     — filter by scan result (Active, Expired, Invalid, …)
 *   pass_type  — filter by pass type (3days, 3weeks, 3months, 1year)
 *   date_from  — ISO date string; lower bound on scanned_at
 *   date_to    — ISO date string; upper bound on scanned_at
 *   page       — page number (default 1)
 *   limit      — page size (default 20, max 100)
 */
export async function listScanLogs(req, res) {
  try {
    const {
      result,
      pass_type,
      date_from,
      date_to,
      source,
      page  = '1',
      limit = '20',
    } = req.query;

    const parsedPage  = Math.max(1, parseInt(page,  10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const payload = await getAdminScanLogs({
      result:    result    || undefined,
      pass_type: pass_type || undefined,
      date_from: date_from || undefined,
      date_to:   date_to   || undefined,
      source:    source    || undefined,
      page:      parsedPage,
      limit:     parsedLimit,
    });

    return res.status(200).json(payload);
  } catch (err) {
    console.error('[admin.scan-logs.controller] listScanLogs error:', err);
    return res.status(500).json({ error: 'Failed to fetch scan logs' });
  }
}
