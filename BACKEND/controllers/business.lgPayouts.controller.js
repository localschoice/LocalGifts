/**
 * controllers/business.lgPayouts.controller.js
 *
 * Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts
 * equivalent of controllers/business.payouts.controller.js. Bank details
 * (GET/PATCH /api/business/payout-details) are DELIBERATELY NOT duplicated
 * here — reused as-is, since a business's bank account is shared across
 * both products (see services/lg.payout.service.js's own header comment).
 *
 * Endpoints:
 *   GET /api/business/lg-payouts/summary     → getLgPayoutSummary
 *   GET /api/business/lg-payouts/batches     → listLgPayoutBatches
 *   GET /api/business/lg-payouts/unredeemed  → listUnredeemedGifts
 *   POST /api/business/lg-payouts/request    → requestLgPayout (LocalGifts 1.0: from EUR 50, partial or full)
 *   POST /api/business/lg-payouts/batches/:batchId/cancel → cancelLgPayoutRequest
 *   GET /api/business/locations/:locationId/lg-finance → getLgFinance
 */

import * as lgPayoutService from '../services/lg.payout.service.js';
import * as lgPayoutRequestService from '../services/lg.payoutRequest.service.js';
import { LG_PAYOUT_DAY, LG_MIN_PAYOUT_REQUEST_CENTS } from '../constants/lgPayouts.js';

function handleError(err, res) {
  if (err.code && err.status) return res.status(err.status).json({ error: err.code, message: err.message, ...(err.suggested_cents ? { suggested_cents: err.suggested_cents } : {}) });
  console.error('[business.lgPayouts] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function getLgPayoutSummary(req, res) {
  try {
    const { partnerId } = req.partner;
    const upcoming = await lgPayoutService.getUpcomingLgPayableForPartner(partnerId);
    return res.status(200).json({ ...upcoming, payout_day: LG_PAYOUT_DAY, min_request_cents: LG_MIN_PAYOUT_REQUEST_CENTS });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function requestLgPayout(req, res) {
  try {
    const { partnerId } = req.partner;
    const amountCents = Number(req.body?.amount_cents);
    const batch = await lgPayoutRequestService.requestLgPayout(partnerId, amountCents, { profileId: req.partner.profileId, role: req.partner.role });
    return res.status(201).json(batch);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function cancelLgPayoutRequest(req, res) {
  try {
    const { partnerId } = req.partner;
    const result = await lgPayoutRequestService.cancelLgPayoutRequest(partnerId, req.params.batchId, { profileId: req.partner.profileId, role: req.partner.role });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listLgPayoutBatches(req, res) {
  try {
    const { partnerId } = req.partner;
    const batches = await lgPayoutService.getLgPayoutBatchHistoryForPartner(partnerId);
    return res.status(200).json(batches);
  } catch (err) {
    return handleError(err, res);
  }
}

/**
 * Direct product requirement (2026-09-23): "business should clearly see
 * which gifts are still not redeemed so they know why they can't request
 * payout."
 */
export async function listUnredeemedGifts(req, res) {
  try {
    const { partnerId } = req.partner;
    const instances = await lgPayoutService.getUnredeemedGiftInstancesForPartner(partnerId);
    return res.status(200).json(instances);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getLgFinance(req, res) {
  try {
    const { partnerId } = req.partner;
    const { locationId } = req.params;
    const { from, to } = req.query;
    const finance = await lgPayoutService.getLgFinanceSummaryForLocation(locationId, partnerId, { from, to });
    return res.status(200).json(finance);
  } catch (err) {
    return handleError(err, res);
  }
}
