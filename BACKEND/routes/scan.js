/**
 * routes/scan.js
 *
 * Public scan-page support routes — used by the /scan/:scan_token vendor page.
 *
 * Routes:
 *   GET  /api/scan/location/:scan_token  → getScanLocation (venue info + deals)
 *   POST /api/scan/use-benefit           → useBenefit (record deal selection)
 */

import { Router } from 'express';
import { getScanLocation, useBenefit } from '../controllers/scan.controller.js';

const router = Router();

// GET /api/scan/location/:scan_token
// Public — returns venue name, city, and active deals for the scan page.
router.get('/location/:scan_token', getScanLocation);

// POST /api/scan/use-benefit
// Public — records that the vendor selected a benefit after a valid scan.
router.post('/use-benefit', useBenefit);

export default router;
