import { Router } from 'express';
import * as areasController from '../controllers/areas.controller.js';

const router = Router();

// GET /api/areas — public, no params
router.get('/', areasController.getAreas);

export default router;
