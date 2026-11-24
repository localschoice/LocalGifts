import { requirePartnerAuth } from './requirePartnerAuth.js';
import { verifyRedeemPinToken } from './requireRedeemPinAuth.js';
import { canAccessPage } from '../constants/teamPermissions.js';

/**
 * Alternative-auth gate for the two redeem entry points ONLY (Phase 2,
 * TASK 6) — a route accepts EITHER a full partner session with the
 * `lg_redeem` permission OR a valid Redeem PIN session, never neither.
 * This closes spec rule 55 ("QR possession does not bypass the signed-in
 * role or Redeem PIN session") — previously
 * `POST /api/lg/scan/redeem` had NO auth requirement at all beyond
 * possessing the venue's `scan_token`; that is a real, deliberate behavior
 * change this task makes, not an incidental one — see
 * BACKEND/API_DOCS_LG.md §21 for the full note. The "check" step
 * (`GET .../gift/:gift_id_public`) and recent-redemptions listing are
 * UNCHANGED — this task's scope, per its own deliverables list, is the
 * `POST .../redeem` action specifically (the actual mutation rule 55 is
 * about), not the read-only lookup around it.
 *
 * Tries the (cheap, local, no network call) Redeem PIN token check first;
 * only falls through to the (network-calling) full Supabase partner-auth
 * path if that doesn't match. Sets EXACTLY ONE of `req.redeemPin` or
 * `req.partner` — callers (controllers/lg.scan.controller.js,
 * controllers/business.lg.scan.controller.js) branch on which is present.
 */
export async function requireRedeemAccess(req, res, next) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (bearerToken) {
    const pinResult = verifyRedeemPinToken(bearerToken);
    if (pinResult) {
      req.redeemPin = pinResult;
      return next();
    }
    // Verified against nothing we recognize as a Redeem PIN token — either
    // a real Supabase access token, or genuinely invalid. Either way, fall
    // through to full partner auth below, which will correctly accept or
    // reject it on its own terms.
  }

  return requirePartnerAuth(req, res, (err) => {
    if (err) return next(err);
    if (!canAccessPage(req.partner, 'lg_redeem')) {
      return res.status(403).json({ status: 'error', error: 'forbidden', message: 'You do not have access to this section' });
    }
    return next();
  });
}
