/**
 * routes/checkout.js
 *
 * Public checkout route — no authentication required.
 * This is the entry point to the purchase funnel.
 *
 * Routes:
 *   POST /api/checkout  → checkout controller
 */

import { Router } from 'express';
import { checkout, checkoutPreview } from '../controllers/checkout.controller.js';

const router = Router();

// GET /api/checkout/preview — validate referral/partner code and return discounted price
router.get('/preview', checkoutPreview);

// POST /api/checkout
// No auth — public. Security relies on Mollie handling payment.
router.post('/', checkout);

export default router;
