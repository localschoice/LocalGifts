/**
 * controllers/admin.assistedOnboarding.controller.js
 *
 * REST controller for Admin-Assisted Onboarding (Review #11).
 * Mounted under /api/admin/onboarding/assisted (all routes requireAdmin).
 */

import * as assistedService from '../services/admin.assistedOnboarding.service.js';

/** Maps a service error to a response; unexpected errors are logged and returned as a generic 500. */
function sendError(res, err, label) {
  if (err.status && err.status < 500) {
    return res.status(err.status).json({
      error: err.code || 'bad_request',
      message: err.message,
      ...(err.existingPartnerId ? { existingPartnerId: err.existingPartnerId } : {}),
    });
  }
  console.error(`[assistedOnboarding] ${label} error:`, err);
  return res.status(500).json({ error: 'internal_error', message: 'Internal server error' });
}

export async function getOptions(req, res) {
  try {
    return res.status(200).json(await assistedService.getAssistedOptions());
  } catch (err) {
    return sendError(res, err, 'getOptions');
  }
}

export async function listDrafts(req, res) {
  try {
    return res.status(200).json(await assistedService.listIncompleteDrafts());
  } catch (err) {
    return sendError(res, err, 'listDrafts');
  }
}

export async function getDraft(req, res) {
  try {
    return res.status(200).json(await assistedService.getDraftDetails(req.params.partnerId));
  } catch (err) {
    return sendError(res, err, 'getDraft');
  }
}

export async function saveDraft(req, res) {
  try {
    const { partnerId, partner, location, gift, payout } = req.body || {};
    const result = await assistedService.saveDraft({ adminId: req.admin?.sub, partnerId, partner, location, gift, payout });
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 'saveDraft');
  }
}

export async function submitAndApprove(req, res) {
  try {
    const { verification, corrections, translations_confirmed: translationsConfirmed, offer } = req.body || {};
    const result = await assistedService.submitAndApprove({ adminId: req.admin?.sub, partnerId: req.params.partnerId, verification, corrections, translationsConfirmed: translationsConfirmed === true, offer: offer && typeof offer === 'object' ? { freeMonths: offer.freeMonths ?? offer.free_months ?? 0, reason: offer.reason ?? null } : null });
    return res.status(200).json(result);
  } catch (err) {
    // submitForReview's own validation errors carry .code + .status = 400
    return sendError(res, err.status ? err : Object.assign(err, { status: err.code ? 400 : 500 }), 'submitAndApprove');
  }
}

// The Admin app's own origin (from the request) is where the payer is sent back to after Mollie.
// Only an origin this backend already trusts (same allow-list idea as CORS) is accepted.
function trustedAdminOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return undefined;
  const trusted = [process.env.ADMIN_APP_URL, process.env.FRONTEND_URL, 'https://locals-choice-admin.vercel.app']
    .filter(Boolean).map((u) => u.replace(/\/+$/, ''));
  return origin.startsWith('http://localhost') || trusted.includes(origin) ? origin : undefined;
}

export async function generatePaymentLink(req, res) {
  try {
    const result = await assistedService.generatePaymentLink({ partnerId: req.params.partnerId, planType: req.body?.plan_type, returnOrigin: trustedAdminOrigin(req), termsAccepted: req.body?.terms_accepted === true });
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 'generatePaymentLink');
  }
}

export async function verifyPayment(req, res) {
  try {
    const result = await assistedService.verifySubscriptionPayment({ adminId: req.admin?.sub, partnerId: req.params.partnerId });
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 'verifyPayment');
  }
}

export async function handover(req, res) {
  try {
    const result = await assistedService.handoverAccount({ adminId: req.admin?.sub, partnerId: req.params.partnerId, email: req.body?.email });
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err, 'handover');
  }
}
