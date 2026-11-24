/**
 * routes/orders.js
 *
 * Customer-facing order detail (mounted at /api/orders in app.js).
 * Vendor status-update lives separately under /api/business (business.js) —
 * this router only ever reads, scoped to the requesting customer.
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import * as orderController from '../controllers/order.controller.js';

const router = Router();

router.use(requireCustomerAuth);

router.get('/:orderId', orderController.getOrder);

export default router;
