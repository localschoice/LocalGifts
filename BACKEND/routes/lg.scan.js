/**
 * routes/lg.scan.js
 *
 * Public Localgifts staff-redemption routes — the "check" and "recent"
 * steps stay fully public, secured only by the venue's scan_token, same
 * pattern as routes/scan.js. The "redeem" step itself now ALSO requires
 * either a Redeem PIN session or a full partner session (Phase 2, TASK 6)
 * — closes spec rule 55 ("QR possession does not bypass the signed-in
 * role or Redeem PIN session"). This is a real, deliberate behavior
 * change: this route previously required no auth beyond scan_token
 * possession. See middleware/requireRedeemAccess.js and
 * BACKEND/API_DOCS_LG.md §21 for the full reasoning.
 *
 * Routes:
 *   GET  /api/lg/scan/location/:scan_token/gift/:gift_id_public → Check (still fully public)
 *   POST /api/lg/scan/redeem                                    → Redeem (now requires Redeem PIN or partner session)
 *   GET  /api/lg/scan/location/:scan_token/recent                → recent redemptions (still fully public)
 */

import { Router } from 'express';
import { checkGift, redeemGift, getRecentRedemptions } from '../controllers/lg.scan.controller.js';
import { requireIdempotencyKey } from '../middleware/requireIdempotencyKey.js';
import { requireRedeemAccess } from '../middleware/requireRedeemAccess.js';
import { IDEMPOTENT_COMMAND } from '../constants/idempotency.js';

const router = Router();

router.get('/location/:scan_token/gift/:gift_id_public', checkGift);
router.get('/location/:scan_token/recent', getRecentRedemptions);
// requireRedeemAccess before requireIdempotencyKey — auth resolves who's
// asking before an idempotency key is even claimed, same ordering
// rationale TASK 5 used elsewhere (a request that never authenticates
// never needs an idempotent_requests row).
router.post('/redeem', requireRedeemAccess, requireIdempotencyKey(IDEMPOTENT_COMMAND.REDEEM_GIFT), redeemGift);

export default router;
