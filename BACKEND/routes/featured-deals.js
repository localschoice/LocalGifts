import { Router } from 'express';
import * as service from '../services/admin.featured-deals.service.js';

const router = Router();

// GET /api/featured-deals — public, active deals only, ordered by sort_order
router.get('/', async (req, res, next) => {
  try {
    const deals = await service.getActiveFeaturedDeals();
    res.status(200).json(deals);
  } catch (error) {
    next(error);
  }
});

export default router;
