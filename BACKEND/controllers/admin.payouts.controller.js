/**
 * controllers/admin.payouts.controller.js
 *
 * Admin cross-vendor payout management — all routes require requireAdmin.
 *
 * Endpoints:
 *   GET  /api/admin/payouts                         → listOverview
 *   GET  /api/admin/payouts/:partnerId               → getDetail
 *   POST /api/admin/payouts/:partnerId/verify        → verify
 *   POST /api/admin/payouts/:partnerId/batches        → createBatch
 *   POST /api/admin/payouts/batches/:batchId/mark-paid → markPaid
 *   POST /api/admin/payouts/batches/:batchId/cancel    → cancelBatch
 */

import * as adminPayoutsService from '../services/admin.payouts.service.js';

function handleError(err, res, fallbackMessage) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error(`[admin.payouts.controller] ${fallbackMessage}:`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listOverview(req, res) {
  try {
    const { search } = req.query;
    const overview = await adminPayoutsService.listVendorPayoutOverview({ search });
    return res.status(200).json(overview);
  } catch (err) {
    return handleError(err, res, 'listOverview error');
  }
}

export async function getDetail(req, res) {
  try {
    const { partnerId } = req.params;
    const detail = await adminPayoutsService.getPartnerPayoutDetail(partnerId);
    return res.status(200).json(detail);
  } catch (err) {
    return handleError(err, res, 'getDetail error');
  }
}

export async function verify(req, res) {
  try {
    const { partnerId } = req.params;
    const adminProfileId = req.admin?.sub ?? null;
    const result = await adminPayoutsService.verifyPayoutDetails(partnerId, adminProfileId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'verify error');
  }
}

export async function createBatch(req, res) {
  try {
    const { partnerId } = req.params;
    const adminProfileId = req.admin?.sub ?? null;
    const batch = await adminPayoutsService.createPayoutBatch(partnerId, adminProfileId);
    return res.status(201).json(batch);
  } catch (err) {
    return handleError(err, res, 'createBatch error');
  }
}

export async function markPaid(req, res) {
  try {
    const { batchId } = req.params;
    const { reference, paid_at } = req.body;
    const adminProfileId = req.admin?.sub ?? null;
    const batch = await adminPayoutsService.markBatchPaid(batchId, adminProfileId, { reference, paidAt: paid_at });
    return res.status(200).json(batch);
  } catch (err) {
    return handleError(err, res, 'markPaid error');
  }
}

export async function cancelBatch(req, res) {
  try {
    const { batchId } = req.params;
    const result = await adminPayoutsService.cancelBatch(batchId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'cancelBatch error');
  }
}
