/**
 * routes/claim.js
 *
 * Customer-facing claim routes (mounted at /api/claim in app.js)
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import { getClaimLocation, createClaim } from '../controllers/claim.controller.js';

const router = Router();

// Public — QR page loads location + deals
router.get('/location/:scan_token', getClaimLocation);

// Auth-gated — customer submits a benefit claim
router.post('/', requireCustomerAuth, createClaim);

export default router;
