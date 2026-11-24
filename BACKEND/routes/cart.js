/**
 * routes/cart.js
 *
 * Cross-location cart routes (mounted at /api/cart in app.js). Per-location
 * cart CRUD lives under /api/locations/:slug/cart (routes/locations.js) —
 * this router only holds the "list every active cart" endpoint, which has
 * no location in its path.
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import * as cartController from '../controllers/cart.controller.js';

const router = Router();

router.use(requireCustomerAuth);

router.get('/', cartController.listCarts);

export default router;
