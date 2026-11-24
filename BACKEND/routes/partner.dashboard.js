/**
 * routes/partner.dashboard.js
 *
 * Private partner dashboard — no login required.
 * Access is controlled entirely by the unguessable dashboard_token
 * embedded in the URL sent to the partner via email.
 *
 * Mounted at: /api/partner/dashboard
 *
 * GET  /:token              → full dashboard summary
 * GET  /:token/referrals   → paginated reward rows
 */

import { Router } from 'express';
import {
  getPartnerDashboard,
  getPartnerReferrals,
} from '../services/partner.dashboard.service.js';

const router = Router();

// ─── GET /api/partner/dashboard/:token ───────────────────────────────────────

router.get('/:token', async (req, res) => {
  try {
    const dashboard = await getPartnerDashboard(req.params.token);

    if (!dashboard) {
      return res.status(404).json({ error: 'Dashboard not found' });
    }

    return res.status(200).json(dashboard);
  } catch (err) {
    console.error('[partner.dashboard] summary error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/partner/dashboard/:token/referrals ─────────────────────────────

router.get('/:token/referrals', async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

    const result = await getPartnerReferrals(req.params.token, { page, limit });

    if (!result) {
      return res.status(404).json({ error: 'Dashboard not found' });
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('[partner.dashboard] referrals error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
