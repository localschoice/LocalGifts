import { Router } from 'express';
import * as benefitsController from '../controllers/benefits.controller.js';
import { optionalCustomerAuth } from '../middleware/optionalCustomerAuth.js';

const router = Router();

// GET /api/benefits — public, active benefits only, ordered by sort_order/relevance
router.get('/', optionalCustomerAuth, benefitsController.getActiveBenefits);

export default router;
