/**
 * routes/validate.js
 *
 * Public validation route — URL encoded in QR codes.
 * Used by venue staff to scan and verify customer passes.
 *
 * Routes:
 *   GET /validate/:pass_id  → validatePass controller
 */

import { Router } from 'express';
import { validatePass } from '../controllers/validate.controller.js';

const router = Router();

// GET /validate/:pass_id
// Public — no auth required. Returns pass validity for venue staff.
router.get('/:pass_id', validatePass);

export default router;
