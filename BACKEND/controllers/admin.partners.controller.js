/**
 * controllers/admin.partners.controller.js
 *
 * Admin partner management — all routes require requireAdmin middleware.
 *
 * Endpoints:
 *   POST  /api/admin/partners              → createPartner
 *   GET   /api/admin/partners              → listPartners
 *   GET   /api/admin/partners/:id          → getPartnerDetail
 *   PATCH /api/admin/partners/:id/toggle   → togglePartner
 */

import {
  createPartner,
  getAdminPartners,
  getAdminPartnerById,
  togglePartnerActive,
  sendPartnerDashboardEmailById,
  createAndSendPartnerInvite,
  updatePartnerVerification,
  updatePartnerLocale,
  approveOnboarding,
  requestOnboardingChanges,
  rejectOnboarding,
  reopenOnboarding,
  acceptCurrentOnboardingData,
  confirmGoLive,
  reissuePartnerOffer,
} from '../services/admin.partners.service.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ─── POST /api/admin/partners ─────────────────────────────────────────────────

export async function createPartnerHandler(req, res) {
  try {
    const { name, email } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'name is required' });
    }
    if (!email || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }

    const partner = await createPartner({ name: name.trim(), email: email.trim().toLowerCase() });

    // Fire invite email — don't await so a mail failure never blocks the response
    createAndSendPartnerInvite(partner.id).catch((err) => {
      console.error('[admin.partners.controller] invite email failed on create:', err);
    });

    return res.status(201).json(partner);
  } catch (err) {
    // Unique constraint on email
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A partner with that email already exists' });
    }
    console.error('[admin.partners.controller] createPartner error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/partners ──────────────────────────────────────────────────

export async function listPartners(req, res) {
  try {
    const { active, onboarding_status } = req.query;

    let activeFilter;
    if (active === 'true')  activeFilter = true;
    if (active === 'false') activeFilter = false;

    const partners = await getAdminPartners({ active: activeFilter, onboardingStatus: onboarding_status });
    return res.status(200).json(partners);
  } catch (err) {
    console.error('[admin.partners.controller] listPartners error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/partners/:id ─────────────────────────────────────────────

export async function getPartnerDetail(req, res) {
  try {
    const { id } = req.params;
    const partner = await getAdminPartnerById(id);

    if (!partner) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    return res.status(200).json(partner);
  } catch (err) {
    console.error('[admin.partners.controller] getPartnerDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/partners/:id/send-dashboard-email ───────────────────────

export async function sendDashboardEmailHandler(req, res) {
  try {
    const { id } = req.params;
    await sendPartnerDashboardEmailById(id);
    return res.status(200).json({ message: 'Dashboard email sent' });
  } catch (err) {
    if (err.message === 'PARTNER_NOT_FOUND') {
      return res.status(404).json({ error: 'Partner not found' });
    }
    console.error('[admin.partners.controller] sendDashboardEmail error:', err);
    return res.status(500).json({ error: 'Email sending failed' });
  }
}

// ─── POST /api/admin/partners/:id/resend-invite ───────────────────────────────

export async function resendInviteHandler(req, res) {
  try {
    const { id } = req.params;
    await createAndSendPartnerInvite(id);
    return res.status(200).json({ message: 'Invite email sent' });
  } catch (err) {
    if (err.message === 'PARTNER_NOT_FOUND') {
      return res.status(404).json({ error: 'Partner not found' });
    }
    console.error('[admin.partners.controller] resendInvite error:', err);
    return res.status(500).json({ error: 'Email sending failed' });
  }
}

// ─── PATCH /api/admin/partners/:id/toggle ─────────────────────────────────────

export async function togglePartner(req, res) {
  try {
    const { id } = req.params;
    const result = await togglePartnerActive(id);

    if (!result) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.partners.controller] togglePartner error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── TASK 36 (Phase 8, part 2) — onboarding-review actions ───────────────────

// PATCH /api/admin/partners/:id/verification
export async function updateVerificationHandler(req, res) {
  try {
    const { id } = req.params;
    const { phone_verified, in_person_verified, verification_note } = req.body || {};
    const result = await updatePartnerVerification(id, { phone_verified, in_person_verified, verification_note });

    if (!result) {
      return res.status(400).json({ error: 'no_fields', message: 'No valid fields to update' });
    }
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.partners.controller] updateVerification error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// PATCH /api/admin/partners/:id/locale — client doc "LG - Review" point 4.
export async function updateLocaleHandler(req, res) {
  try {
    const { id } = req.params;
    const { locale } = req.body || {};
    const result = await updatePartnerLocale(id, locale, req.admin?.sub);
    return res.status(200).json(result);
  } catch (err) {
    if (err.code && err.status) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[admin.partners.controller] updateLocale error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /api/admin/partners/:id/approve
export async function approveOnboardingHandler(req, res) {
  try {
    const { id } = req.params;
    const offer = req.body?.offer_free_months == null ? null : { freeMonths: req.body.offer_free_months, reason: req.body.offer_reason };
    const result = await approveOnboarding(id, req.admin.sub, { translationsConfirmed: req.body?.translations_confirmed === true, offer });
    const offerError = offerErrorResponse(result.error);
    if (offerError) return res.status(offerError.status).json(offerError.body);
    if (result.error === 'translations_incomplete') {
      return res.status(409).json({ error: 'translations_incomplete', missing: result.missing, message: 'Add the missing Dutch / English Gift text before approving.' });
    }
    if (result.error === 'translations_not_confirmed') {
      return res.status(409).json({ error: 'translations_not_confirmed', message: 'Check the Dutch and English Gift text and confirm the translations before approving.' });
    }

    if (result.error === 'not_found') {
      return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    }
    if (result.error === 'invalid_status') {
      return res.status(400).json({ error: 'invalid_status', message: 'This business is not awaiting review.' });
    }
    if (result.error === 'not_verified') {
      return res.status(400).json({ error: 'not_verified', message: 'Verify by phone or in person before approving.' });
    }
    if (result.error === 'reference_value_unverified') {
      return res.status(409).json({ error: 'reference_value_unverified', message: 'This Offer cannot be approved yet: verify its t.w.v. first.' });
    }
    if (result.error === 'gift_not_classified') {
      return res.status(409).json({ error: 'gift_not_classified', message: 'Choose at least one active category for the first Gift before approving. Interests and moments are optional.' });
    }
    return res.status(200).json(result.data);
  } catch (err) {
    console.error('[admin.partners.controller] approveOnboarding error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// Selected Partners (15 Dec 2026): error codes shared by approve and reissue.
function offerErrorResponse(code) {
  if (code === 'invalid_offer') return { status: 400, body: { error: 'invalid_offer', message: 'Choose Standard or 3, 6 or 9 free months.' } };
  if (code === 'already_paid') return { status: 409, body: { error: 'already_paid', message: 'This business has already paid. Its annual fee is locked.' } };
  if (code === 'payment_in_progress') return { status: 409, body: { error: 'payment_in_progress', message: 'A payment for the current offer is still being processed. Try again once it has finished.' } };
  if (code === 'subscription_active') return { status: 409, body: { error: 'subscription_active', message: 'This business still has an active subscription. A new offer can be assigned once it has ended.' } };
  return null;
}

// POST /api/admin/partners/:id/offer/reissue
export async function reissueOfferHandler(req, res) {
  try {
    const result = await reissuePartnerOffer(req.params.id, req.admin.sub, { freeMonths: req.body?.free_months, reason: req.body?.reason });
    const offerError = offerErrorResponse(result.error);
    if (offerError) return res.status(offerError.status).json(offerError.body);
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    if (result.error === 'invalid_status') return res.status(400).json({ error: 'invalid_status', message: 'An offer can only be assigned after approval and before payment, or to a live business whose subscription has ended.' });
    return res.status(200).json({ offer: result.data });
  } catch (err) {
    console.error('[admin.partners.controller] reissueOffer error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /api/admin/partners/:id/request-changes
export async function requestChangesHandler(req, res) {
  try {
    const { id } = req.params;
    const { note } = req.body || {};

    if (!note || typeof note !== 'string' || !note.trim()) {
      return res.status(400).json({ error: 'note_required', message: 'A note is required so the business knows what to fix.' });
    }

    const result = await requestOnboardingChanges(id, req.admin.sub, note);

    if (result.error === 'not_found') {
      return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    }
    if (result.error === 'invalid_status') {
      return res.status(400).json({ error: 'invalid_status', message: 'This business is not awaiting review.' });
    }
    return res.status(200).json(result.data);
  } catch (err) {
    console.error('[admin.partners.controller] requestChanges error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /api/admin/partners/:id/reject
export async function rejectOnboardingHandler(req, res) {
  try {
    const { id } = req.params;
    const { note } = req.body || {};

    // Pre-launch 50-point check #5 fix — a reason is required, same bar
    // request-changes already enforced (a rejection is terminal, so the
    // business needs to know why more, not less).
    if (!note || typeof note !== 'string' || !note.trim()) {
      return res.status(400).json({ error: 'note_required', message: 'A reason is required — this is terminal, the business deserves to know why.' });
    }

    const result = await rejectOnboarding(id, req.admin.sub, note);

    if (result.error === 'not_found') {
      return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    }
    if (result.error === 'invalid_status') {
      return res.status(400).json({ error: 'invalid_status', message: 'This business is not awaiting review.' });
    }
    return res.status(200).json(result.data);
  } catch (err) {
    console.error('[admin.partners.controller] rejectOnboarding error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /api/admin/partners/:id/reopen — direct project-owner request
// (2026-09-18): let an admin put a genuinely `rejected` application back
// into `in_review` after being convinced off-platform.
export async function reopenOnboardingHandler(req, res) {
  try {
    const { id } = req.params;
    const result = await reopenOnboarding(id, req.admin.sub);

    if (result.error === 'not_found') {
      return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    }
    if (result.error === 'invalid_status') {
      return res.status(400).json({ error: 'invalid_status', message: 'This business is not rejected — nothing to reopen.' });
    }
    return res.status(200).json(result.data);
  } catch (err) {
    console.error('[admin.partners.controller] reopenOnboarding error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /api/admin/partners/:id/accept-current-data — see
// acceptCurrentOnboardingData's own doc comment.
const ACCEPT_DATA_ERROR = {
  not_found: [404, 'Partner, location or Gift not found'],
  invalid_status: [400, 'Only an approved or paid business awaiting go-live can accept changes.'],
  no_approved_review: [400, 'No approved review found for this business.'],
  no_changes: [400, 'Nothing has changed since approval.'],
};

export async function acceptCurrentDataHandler(req, res) {
  try {
    const result = await acceptCurrentOnboardingData(req.params.id, req.admin.sub);
    if (result.error) {
      const [status, message] = ACCEPT_DATA_ERROR[result.error];
      return res.status(status).json({ error: result.error, message });
    }
    return res.status(200).json(result.data);
  } catch (err) {
    console.error('[admin.partners.controller] acceptCurrentData error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── TASK 1 (Tracks 03+04) — Confirm Go Live ─────────────────────────────────
// POST /api/admin/partners/:id/confirm-go-live
const CONFIRM_GO_LIVE_ERROR_STATUS = {
  not_found: 404,
  not_paid_awaiting_activation: 400,
  already_live: 400,
  no_approved_review: 400,
  gift_not_approved: 400,
  revision_mismatch: 409,
  not_verified: 400,
  subscription_not_active: 400,
  location_invalid: 400,
  payout_not_verified: 400,
  mollie_not_ready: 400,
  business_blocked: 400,
  gift_invalid: 400,
  reference_value_unverified: 400,
};

export async function confirmGoLiveHandler(req, res) {
  try {
    const { id } = req.params;
    const { correlationId } = req.body || {};
    const result = await confirmGoLive(id, req.admin.sub, correlationId);
    return res.status(200).json(result);
  } catch (err) {
    const status = CONFIRM_GO_LIVE_ERROR_STATUS[err.code];
    if (status) {
      const body = { error: err.code, message: err.message };
      if (err.fields) body.fields = err.fields;
      return res.status(status).json(body);
    }
    console.error('[admin.partners.controller] confirmGoLive error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
