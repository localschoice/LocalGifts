/**
 * controllers/admin.dashboard.controller.js
 *
 * GET /api/admin/dashboard → aggregated operational stats.
 */

import { getDashboardStats, getNeedsAttention } from '../services/admin.dashboard.service.js';

export async function getDashboard(req, res) {
  try {
    // Direct user request — one round trip still, run in parallel: the
    // dashboard's own two concerns (steady-state stats + "needs attention"
    // counts) are separate functions in the service for readability, not
    // separate endpoints.
    const [stats, needs_attention] = await Promise.all([getDashboardStats(), getNeedsAttention()]);
    return res.status(200).json({ ...stats, needs_attention });
  } catch (err) {
    console.error('[admin.dashboard.controller] getDashboard error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
