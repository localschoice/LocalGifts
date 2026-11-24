/**
 * controllers/admin.lgPayouts.controller.js
 *
 * Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts
 * equivalent of controllers/admin.payouts.controller.js. `verify` is
 * DELIBERATELY the same shared `verifyPayoutDetails` LC's own admin
 * payouts already use — bank-details verification is one real event
 * covering both products (see services/admin.lgPayouts.service.js's own
 * header comment).
 *
 * Endpoints:
 *   GET  /api/admin/lg-payouts                            → listOverview
 *   GET  /api/admin/lg-payouts/:partnerId                  → getDetail
 *   POST /api/admin/lg-payouts/:partnerId/verify            → verify
 *   POST /api/admin/lg-payouts/:partnerId/reject            → reject
 *   PUT  /api/admin/lg-payouts/:partnerId/details            → adminEditDetails
 *   POST /api/admin/lg-payouts/:partnerId/batches            → createBatch
 *   POST /api/admin/lg-payouts/batches/:batchId/mark-paid     → markPaid
 *   POST /api/admin/lg-payouts/batches/:batchId/cancel         → cancelBatch
 */

import * as adminLgPayoutsService from '../services/admin.lgPayouts.service.js';

function handleError(err, res, fallbackMessage) {
  if (err.code && err.status) return res.status(err.status).json({ error: err.code, message: err.message });
  console.error(`[admin.lgPayouts.controller] ${fallbackMessage}:`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listOverview(req, res) {
  try {
    const { search } = req.query;
    const overview = await adminLgPayoutsService.listLgVendorPayoutOverview({ search });
    return res.status(200).json(overview);
  } catch (err) {
    return handleError(err, res, 'listOverview error');
  }
}

export async function getDetail(req, res) {
  try {
    const { partnerId } = req.params;
    const detail = await adminLgPayoutsService.getPartnerLgPayoutDetail(partnerId);
    return res.status(200).json(detail);
  } catch (err) {
    return handleError(err, res, 'getDetail error');
  }
}

export async function verify(req, res) {
  try {
    const { partnerId } = req.params;
    const adminProfileId = req.admin?.sub ?? null;
    const result = await adminLgPayoutsService.verifyPayoutDetails(partnerId, adminProfileId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'verify error');
  }
}

export async function reject(req, res) {
  try {
    const { partnerId } = req.params;
    const { note } = req.body;
    const adminProfileId = req.admin?.sub ?? null;
    const result = await adminLgPayoutsService.rejectPayoutDetails(partnerId, adminProfileId, note);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'reject error');
  }
}

export async function adminEditDetails(req, res) {
  try {
    const { partnerId } = req.params;
    const { account_holder_name, iban, bank_name } = req.body;
    const adminId = req.admin?.sub ?? null;
    const result = await adminLgPayoutsService.adminUpsertPayoutDetails(partnerId, adminId, {
      accountHolderName: account_holder_name,
      iban,
      bankName: bank_name,
    });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'adminEditDetails error');
  }
}

export async function createBatch(req, res) {
  try {
    const { partnerId } = req.params;
    const adminProfileId = req.admin?.sub ?? null;
    const batch = await adminLgPayoutsService.createLgPayoutBatch(partnerId, adminProfileId);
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
    const batch = await adminLgPayoutsService.markLgBatchPaid(batchId, adminProfileId, { reference, paidAt: paid_at });
    return res.status(200).json(batch);
  } catch (err) {
    return handleError(err, res, 'markPaid error');
  }
}

export async function cancelBatch(req, res) {
  try {
    const { batchId } = req.params;
    const result = await adminLgPayoutsService.cancelLgBatch(batchId, { actorId: req.admin?.sub ?? null });
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res, 'cancelBatch error');
  }
}
