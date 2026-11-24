import { Router } from 'express';
import { search, reverse, nearestCity, place } from '../controllers/geocode.controller.js';
import { memoryRateLimit } from '../middleware/memoryRateLimit.js';

// Google Places costs money per call: a per-IP brake on the two endpoints that reach it.
const googleBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 150 });

const router = Router();

router.get('/search', googleBrake, search);
router.get('/reverse', reverse);
router.get('/nearest-city', nearestCity);
router.get('/place/:placeId', googleBrake, place);

export default router;
