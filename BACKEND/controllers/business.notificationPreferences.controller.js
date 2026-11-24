/**
 * controllers/business.notificationPreferences.controller.js
 *
 * GET/PATCH /api/business/notification-preferences (Phase 3, TASK 8).
 *
 * Owner-only for PATCH, checked inline — same convention as
 * business.redeemPin.controller.js and business.payouts.controller.js
 * (`req.partner.role !== 'owner'` → 403 `owner_only`). Notification
 * preferences aren't listed as a capability row in constants/
 * teamPermissions.js's §4-derived access matrix, but §9 groups this
 * screen under the same "More and account" area as Team & security and
 * Plan & billing — both already Owner-only elsewhere in this codebase
 * (OWNER_ONLY_PAGES: 'settings'). Treated as Owner-only by the same
 * reasoning; stated here as an assumption, not confirmed by an explicit
 * spec rule. GET is readable by any authenticated business role (same
 * as GET /api/business/capabilities) — no reason to hide read access.
 */

import * as notificationPreferencesService from '../services/business.notificationPreferences.service.js';

export async function getPreferences(req, res, next) {
  try {
    const prefs = await notificationPreferencesService.getOrCreatePreferences(req.partner.partnerId);
    res.json(prefs);
  } catch (error) {
    next(error);
  }
}

export async function updatePreferencesHandler(req, res, next) {
  try {
    if (req.partner.role !== 'owner') {
      return res.status(403).json({ status: 'error', error: 'owner_only', message: 'Only the business owner can manage notification preferences.' });
    }
    const updated = await notificationPreferencesService.updatePreferences(req.partner.partnerId, req.body ?? {});
    res.json(updated);
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ status: 'error', error: error.code, message: error.message });
    }
    next(error);
  }
}
