import { Router } from 'express';
import * as categoriesController from '../controllers/categories.controller.js';

const router = Router();

// GET /api/categories — public, no params
router.get('/', categoriesController.getCategories);

export default router;
