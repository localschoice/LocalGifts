/**
 * routes/vendor.claims.js
 *
 * Mounted at /api/vendor/claims in app.js
 * Access gated by dashboard_token (no traditional auth cookie required)
 */

import { Router } from 'express';
import {
  getVendorClaims,
  acceptClaim,
  rejectClaim,
} from '../controllers/vendor.claims.controller.js';

const router = Router();

router.get('/:dashboard_token',                        getVendorClaims);
router.patch('/:dashboard_token/:claim_id/accept',     acceptClaim);
router.patch('/:dashboard_token/:claim_id/reject',     rejectClaim);

export default router;
