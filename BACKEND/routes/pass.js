/**
 * routes/pass.js
 *
 * Private My Pass route — accessed by the customer from their confirmation email.
 * Access is controlled by the secure_token being unguessable (no login required).
 *
 * Routes:
 *   GET /api/pass/types               → getPassTypes controller (public, no token)
 *   GET /api/pass/:token              → getPass controller
 *   GET /api/pass/:token/dashboard    → credit summary
 *   GET /api/pass/:token/referrals    → paginated referral history
 */

import { Router } from 'express';
import { getPass, getPassTypes } from '../controllers/pass.controller.js';
import {
  getPassDashboard,
  getPassReferrals,
} from '../services/pass.dashboard.service.js';

const router = Router();

// GET /api/pass/types
// Public — must be registered before /:token so it isn't swallowed by it
router.get('/types', getPassTypes);

// GET /api/pass/:token
// No auth middleware — security is the unguessability of the 64-char hex token
router.get('/:token', getPass);

// ─── GET /api/pass/:token/dashboard ──────────────────────────────────────────

router.get('/:token/dashboard', async (req, res) => {
  try {
    const dashboard = await getPassDashboard(req.params.token);

    if (!dashboard) {
      return res.status(404).json({ error: 'Pass not found' });
    }

    return res.status(200).json(dashboard);
  } catch (err) {
    console.error('[pass.dashboard] dashboard error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/pass/:token/referrals ──────────────────────────────────────────

router.get('/:token/referrals', async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));

    const result = await getPassReferrals(req.params.token, { page, limit });

    if (!result) {
      return res.status(404).json({ error: 'Pass not found' });
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('[pass.dashboard] referrals error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
