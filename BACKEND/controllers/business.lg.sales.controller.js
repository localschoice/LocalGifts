/**
 * controllers/business.lg.sales.controller.js
 *
 * Merchant Sales list + detail + delivery correction (Phase 4, TASK 12).
 * Mounted under requirePartnerAuth in routes/business.js. List/detail are
 * readable by any role holding 'lg_gifts' (same gate the rest of the Gifts
 * area uses — Sales is part of that same merchant area, no new permission
 * template was introduced for it); delivery correction is Owner/Manager
 * only (rule 38), checked inline here, same pattern
 * business.lg.refund.controller.js already established for its own
 * Owner/Manager-only action.
 */

import * as salesService from '../services/business.lg.sales.service.js';
import { assertOwnedLocation } from '../services/business.lg.service.js';
import { actorTypeFromPartnerRole } from '../constants/auditEvents.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';

/**
 * Rule 38: "Allow Owner or Manager to correct only the recipient email
 * address." Staff is excluded even if they hold the lg_gift_manager
 * template — this is a role-table restriction, not a permission-template
 * one, same class of check refundGiftInstance already makes for refunds.
 */
function requireOwnerOrManager(req, res) {
  if (req.partner.role === 'owner' || req.partner.role === 'manager') return true;
  res.status(403).json({
    status: 'error',
    error: 'owner_or_manager_only',
    message: 'Only an Owner or Manager can correct gift delivery.',
  });
  return false;
}

// ─── GET /api/business/locations/:locationId/lg/sales ──────────────────────

export async function listSales(req, res, next) {
  try {
    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return res.status(404).json({ status: 'error', error: 'location_not_found' });

    const { filter, page, limit, start_date: startDate, end_date: endDate } = req.query;
    const result = await salesService.listSalesForLocation(req.params.locationId, {
      filter,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      startDate,
      endDate,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/business/locations/:locationId/lg/sales/:instanceId ──────────

export async function getSaleDetail(req, res, next) {
  try {
    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return res.status(404).json({ status: 'error', error: 'location_not_found' });

    const sale = await salesService.getSaleDetailForLocation(req.params.instanceId, req.params.locationId, {
      role: req.partner.role,
      refundPermission: req.partner.refundPermission,
    });
    if (!sale) return res.status(404).json({ status: 'error', error: 'not_found' });
    res.json(sale);
  } catch (error) {
    next(error);
  }
}

// ─── POST /api/business/locations/:locationId/lg/sales/:instanceId/correct-delivery ─

export async function correctDelivery(req, res, next) {
  try {
    if (!requireOwnerOrManager(req, res)) return;

    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return sendIdempotent(req, res, 404, { error: 'location_not_found' });

    const actor = { actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role) };
    const recipientEmail = req.body?.recipientEmail ?? null;

    const updated = await salesService.correctDeliveryForLocation(req.params.instanceId, req.params.locationId, actor, recipientEmail);
    return sendIdempotent(req, res, 200, updated);
  } catch (error) {
    if (error.status) {
      // A handled business error (not found, wrong status, send failure) is
      // a definitive, deterministic response for this idempotency key —
      // cache it, same posture as refund/publish/pause.
      return sendIdempotent(req, res, error.status, { error: error.code ?? 'error', message: error.message });
    }
    console.error('[business.lg.sales] correctDelivery error:', error);
    // Release on a genuinely unexpected failure only, so a retry isn't
    // stuck replaying a transient 500.
    await releaseIdempotent(req);
    next(error);
  }
}

// ─── POST /api/business/locations/:locationId/lg/sales/:instanceId/resend ─

/**
 * Refund & Resend spec (26 Nov 2026): "Cadeau opnieuw versturen" to the original recipient. Role, status, channel and the five-minute
 * cooldown are checked in the service by the same evaluation Sale Detail shows. A refusal carries `reason`, the code the page translates.
 */
export async function resendGift(req, res, next) {
  try {
    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return sendIdempotent(req, res, 404, { error: 'location_not_found' });

    const actor = { actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role), partnerId: req.partner.partnerId };
    const viewer = { role: req.partner.role, refundPermission: req.partner.refundPermission };
    const result = await salesService.resendGiftForLocation(req.params.instanceId, req.params.locationId, viewer, actor);
    return sendIdempotent(req, res, 200, result);
  } catch (error) {
    if (error.status) {
      return sendIdempotent(req, res, error.status, { error: error.code ?? 'error', message: error.message, ...(error.reason ? { reason: error.reason } : {}) });
    }
    console.error('[business.lg.sales] resendGift error:', error);
    await releaseIdempotent(req);
    next(error);
  }
}
