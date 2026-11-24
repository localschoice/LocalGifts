/**
 * controllers/business.lg.refund.controller.js
 *
 * Merchant-initiated refunds (Phase 3, TASK 7). Mounted under
 * requirePartnerAuth (full session ONLY — refunds are never Redeem-PIN-
 * session-eligible, per the role table's "Direct refund" row: Owner=Yes,
 * Manager=only with refund_permission, Redeem-only staff=No; a PIN
 * session has no refund_permission concept at all) +
 * requireIdempotencyKey (spec rule 43) in routes/business.js.
 */

import { refundInstanceForPartner } from '../services/business.lg.refund.service.js';
import { actorTypeFromPartnerRole } from '../constants/auditEvents.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';

/**
 * Role table's "Direct refund" row, enforced server-side (spec rule 45):
 * Owner always allowed; Manager only with refund_permission=true on their
 * own partner_members row (see middleware/requirePartnerAuth.js, which
 * always sets refundPermission=true for an Owner unconditionally); Staff
 * never, regardless of any permission_templates they hold — refund is not
 * a template-gated capability at all.
 */
function requireRefundEligibleRole(req, res) {
  if (req.partner.role === 'owner') return true;
  if (req.partner.role === 'manager' && req.partner.refundPermission) return true;
  res.status(403).json({
    status: 'error',
    error: 'refund_not_permitted',
    message: 'You do not have permission to issue refunds for this business.',
  });
  return false;
}

// ─── POST /api/business/locations/:locationId/lg/instances/:instanceId/refund ─

export async function refundGiftInstance(req, res, next) {
  try {
    if (!requireRefundEligibleRole(req, res)) return;

    const reason = req.body?.reason;
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return sendIdempotent(req, res, 400, { error: 'reason_required', message: 'reason is required' });
    }

    const actor = { actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role) };

    // Pre-launch QA point 28 — optional partial-refund amount, same
    // contract as the admin path (omit for full refund).
    const updated = await refundInstanceForPartner(
      req.params.instanceId,
      req.params.locationId,
      req.partner.partnerId,
      actor,
      reason.trim(),
      req.body?.amount_cents ?? null
    );

    return sendIdempotent(req, res, 200, updated);
  } catch (error) {
    if (error.status) {
      // A handled business error (not found, not eligible, no payment,
      // Mollie declined) is a definitive, deterministic response for this
      // idempotency key — cache it, same posture as the admin path (Task 5).
      // W02: `error` is the code the interface translates; the English text is only `message`, same shape as correct-delivery.
      return sendIdempotent(req, res, error.status, { error: error.code ?? 'error', message: error.message });
    }
    console.error('[business.lg.refund] refundGiftInstance error:', error);
    // Idempotency Keys (Task 5) — release on genuinely unexpected failure
    // only, so a retry isn't stuck replaying a transient 500.
    await releaseIdempotent(req);
    next(error);
  }
}
