import express from 'express';
import { getFeatured } from '../controllers/featured-location.controller.js';

const router = express.Router();

router.get('/', getFeatured);

export default router;
