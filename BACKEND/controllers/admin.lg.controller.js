/**
 * controllers/admin.lg.controller.js
 *
 * Admin extension for Localgifts (brief §10) — all routes require
 * requireAdmin. Mounted in routes/admin.js under /api/admin/lg/*.
 */

import * as adminLgService from '../services/admin.lg.service.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';
import { ACTOR_TYPE } from '../constants/auditEvents.js';

function paginationParams(req) {
  return {
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)),
  };
}

// ─── GET /api/admin/lg/gifts ───────────────────────────────────────────────────

export async function listGiftTemplates(req, res) {
  try {
    const { location_id, status, search } = req.query;
    const result = await adminLgService.listGiftTemplates({ location_id, status, search, ...paginationParams(req) });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lg] listGiftTemplates error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/instances ───────────────────────────────────────────────

export async function listInstances(req, res) {
  try {
    const { location_id, status, search, payment_status, redemption_status } = req.query;
    const is_gift = req.query.is_gift !== undefined ? req.query.is_gift === 'true' : undefined;
    const result = await adminLgService.listInstances({ location_id, status, payment_status, redemption_status, is_gift, search, ...paginationParams(req) });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lg] listInstances error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/instances/:id ───────────────────────────────────────────

export async function getInstanceDetail(req, res) {
  try {
    const instance = await adminLgService.getInstanceById(req.params.id);
    if (!instance) return res.status(404).json({ error: 'Gift instance not found' });
    return res.status(200).json(instance);
  } catch (err) {
    console.error('[admin.lg] getInstanceDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/instances/:id/resend-delivery ─────────────────────────

export async function resendDelivery(req, res) {
  try {
    // Direct user request — admin can now correct a typo'd recipient email
    // before resending, not just resend to the existing address.
    const updated = await adminLgService.resendDelivery(req.params.id, req.body?.recipient_email);
    console.log(`[admin] LG delivery resent | instance=${req.params.id} | by admin: ${req.admin?.email ?? 'unknown'}`);
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[admin.lg] resendDelivery error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/instances/:id/notify-sender ────────────────────────

export async function notifySender(req, res) {
  try {
    const result = await adminLgService.notifySender(req.params.id);
    console.log(`[admin] LG sender notified | instance=${req.params.id} | by admin: ${req.admin?.email ?? 'unknown'}`);
    return res.status(200).json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[admin.lg] notifySender error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/instances/:id/refund ───────────────────────────────────

export async function refund(req, res) {
  try {
    // Audit Logging (Task 4's refund_issued, wired here per Task 7 — Gap 2)
    // — reason is optional for the admin path (unlike the merchant path,
    // which requires it; an admin acting on a support ticket may not
    // always have a free-text justification handy).
    // Pre-launch QA point 28 — amount_cents is optional; omit for a full
    // refund (backward compatible), pass a positive integer for a partial
    // monetary refund. Validated/bounded for real in lg.refund.service.js.
    const updated = await adminLgService.refundInstance(req.params.id, {
      actorId: req.admin?.sub ?? null,
      actorType: ACTOR_TYPE.ADMIN,
      reason: req.body?.reason ?? null,
      amountCents: req.body?.amount_cents ?? null,
    });
    console.log(`[admin] LG gift refunded | instance=${req.params.id} | by admin: ${req.admin?.email ?? 'unknown'}`);
    return sendIdempotent(req, res, 200, updated);
  } catch (err) {
    if (err.status) return sendIdempotent(req, res, err.status, { error: err.message });
    console.error('[admin.lg] refund error:', err);
    // Idempotency Keys (Phase 2, TASK 5) — release on genuinely unexpected
    // failure, see middleware/requireIdempotencyKey.js. A handled business
    // error (err.status, above — e.g. "already refunded") IS cached, since
    // that's a definitive, deterministic response for this key; only a
    // true bug/infra failure releases the key for a clean retry.
    await releaseIdempotent(req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/deliveries ──────────────────────────────────────────────
// LocalGifts 1.0 section 14: monitor scheduled deliveries (upcoming / overdue), failures and cancellations.

export async function getDeliveries(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    return res.status(200).json(await adminLgService.listDeliveries({ view: req.query.view || 'upcoming', page, limit }));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[admin.lg] getDeliveries error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/attention ───────────────────────────────────────────────

export async function getAttentionFeed(req, res) {
  try {
    const feed = await adminLgService.getAttentionFeed();
    return res.status(200).json(feed);
  } catch (err) {
    console.error('[admin.lg] getAttentionFeed error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/financial-overview ──────────────────────────────────────
// Critical Blocker #1 — the authoritative financial summary that Admin uses
// to verify figures match what Business sees. Separates all four pillars:
// Payments received | Value redeemed | Payable | Payouts completed.
// Optional ?location_id= scopes to one location.

export async function getFinancialOverview(req, res) {
  try {
    const { location_id } = req.query;
    const overview = await adminLgService.getLgFinancialOverview({ location_id });
    return res.status(200).json(overview);
  } catch (err) {
    console.error('[admin.lg] getFinancialOverview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/payments/:id/retry ─────────────────────────────────────
// Pre-launch QA fix (point 30, "Post-payment failure recovery") — the real
// manual recovery action for a Mollie-confirmed-paid LG payment stuck at
// 'pending' because post-payment processing threw the first time.

export async function retryStuckPayment(req, res) {
  try {
    const { id } = req.params;
    const result = await adminLgService.retryStuckLgPayment(id, req.admin.sub);
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Payment not found' });
    if (result.error === 'not_stuck') return res.status(400).json({ error: 'not_stuck', message: 'This payment is not in a recoverable stuck state.' });
    if (result.error === 'already_resolved') return res.status(409).json({ error: 'already_resolved', message: 'This payment already has a Gift instance — nothing to retry.' });
    if (result.error === 'intent_not_found') return res.status(404).json({ error: 'intent_not_found', message: 'The original checkout intent for this payment could not be found.' });
    if (result.error === 'retry_failed') return res.status(422).json({ error: 'retry_failed', message: result.message });
    console.log(`[admin] LG stuck payment retried successfully | payment=${id} | gift_instance=${result.giftInstanceId} | by admin: ${req.admin?.email ?? 'unknown'}`);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lg] retryStuckPayment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/reviews ─────────────────────────────────────────────────

export async function listReviews(req, res) {
  try {
    const { location_id } = req.query;
    const submitted = req.query.submitted !== undefined ? req.query.submitted === 'true' : undefined;
    const result = await adminLgService.listReviews({ location_id, submitted, ...paginationParams(req) });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lg] listReviews error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/reviews/:id/hide ───────────────────────────────────────
// Point 42 ("Review attribution + moderation") — Admin handling of
// obvious abuse/spam in a submitted customer review.

export async function hideReview(req, res) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const result = await adminLgService.hideReview(id, req.admin.sub, reason);
    if (result.error === 'reason_required') return res.status(400).json({ error: 'reason_required', message: 'A reason is required to hide a review.' });
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Review not found' });
    if (result.error === 'not_submitted') return res.status(400).json({ error: 'not_submitted', message: 'This review has not been submitted yet.' });
    if (result.error === 'already_hidden') return res.status(409).json({ error: 'already_hidden', message: 'This review is already hidden.' });
    return res.status(200).json(result.review);
  } catch (err) {
    console.error('[admin.lg] hideReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/reviews/:id/unhide ─────────────────────────────────────

export async function unhideReview(req, res) {
  try {
    const { id } = req.params;
    const result = await adminLgService.unhideReview(id, req.admin.sub);
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Review not found' });
    if (result.error === 'not_hidden') return res.status(409).json({ error: 'not_hidden', message: 'This review is not currently hidden.' });
    return res.status(200).json(result.review);
  } catch (err) {
    console.error('[admin.lg] unhideReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── Gift Reviews (TASK 37, Phase 8 part 4) ────────────────────────────────────
// Not to be confused with listReviews above (customer post-use ratings) —
// this is the per-Gift admin approval queue for Gifts published after a
// business's first (that first one is reviewed at the business level,
// TASK 36's Partners area).

// ─── Refund follow-up (Voucher 1.0): POST /api/admin/lg/instances/:id/refund/{retry,release,reconcile} ───

const refundFollowUp = (action, name) => async (req, res) => {
  try {
    const updated = await action(req);
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    console.error(`[admin.lg] ${name} error:`, err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const retryRefund = refundFollowUp((req) => adminLgService.retryRefund(req.params.id, { actorId: req.admin.sub }), 'retryRefund');
export const releaseRefund = refundFollowUp((req) => adminLgService.releaseRefundLock(req.params.id, { actorId: req.admin.sub, reason: req.body?.reason }), 'releaseRefund');
export const reconcileRefund = refundFollowUp((req) => adminLgService.reconcileRefund(req.params.id), 'reconcileRefund');

// ─── POST / DELETE /api/admin/lg/gifts/:id/reference-value (Voucher 1.0) ────

function sendReferenceValueResult(res, result) {
  if (result.error === 'not_found') return res.status(404).json({ error: 'not_found' });
  if (result.error) return res.status(400).json({ error: result.error, message: result.message });
  return res.status(200).json(result.gift);
}

export async function verifyReferenceValue(req, res) {
  try {
    return sendReferenceValueResult(res, await adminLgService.verifyGiftReferenceValue(req.params.id, req.body?.reference_value_cents, req.admin.sub));
  } catch (err) {
    console.error('[admin.lg] verifyReferenceValue error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function clearReferenceValueVerification(req, res) {
  try {
    return sendReferenceValueResult(res, await adminLgService.clearGiftReferenceVerification(req.params.id, req.admin.sub));
  } catch (err) {
    console.error('[admin.lg] clearReferenceValueVerification error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/lg/gift-reviews ────────────────────────────────────────────

export async function listGiftReviews(req, res) {
  try {
    const { status } = req.query;
    const result = await adminLgService.listGiftReviews({ status, ...paginationParams(req) });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lg] listGiftReviews error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/gift-reviews/:id/approve ───────────────────────────────

export async function approveGiftReview(req, res) {
  try {
    const { id } = req.params;
    const result = await adminLgService.approveGiftReview(id, req.admin.sub, { translationsConfirmed: req.body?.translations_confirmed === true });
    if (result.error === 'translations_incomplete' || result.error === 'translations_not_confirmed') return res.status(409).json({ error: result.error, message: result.message, missing: result.missing });
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Review request not found' });
    if (result.error === 'gift_not_found') return res.status(404).json({ error: 'gift_not_found', message: 'The Gift for this request no longer exists.' });
    if (result.error === 'invalid_status') return res.status(400).json({ error: 'invalid_status', message: 'This review request is not pending.' });
    if (result.error === 'gift_incomplete') return res.status(400).json({ error: 'gift_incomplete', message: result.message });
    if (result.error === 'gift_not_classified') return res.status(409).json({ error: 'gift_not_classified', message: result.message });
    if (result.error === 'reference_value_unverified') return res.status(409).json({ error: 'reference_value_unverified', message: result.message });
    if (result.error === 'business_not_live') return res.status(409).json({ error: 'business_not_live', message: result.message });
    return res.status(200).json(result.reviewRequest);
  } catch (err) {
    console.error('[admin.lg] approveGiftReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/lg/gift-reviews/:id/reject ────────────────────────────────

export async function rejectGiftReview(req, res) {
  try {
    const { id } = req.params;
    const { note } = req.body || {};
    if (!note || typeof note !== 'string' || !note.trim()) {
      return res.status(400).json({ error: 'note_required', message: 'A note is required so the business knows what to fix.' });
    }

    const result = await adminLgService.rejectGiftReview(id, req.admin.sub, note);
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found', message: 'Review request not found' });
    if (result.error === 'invalid_status') return res.status(400).json({ error: 'invalid_status', message: 'This review request is not pending.' });
    return res.status(200).json(result.reviewRequest);
  } catch (err) {
    console.error('[admin.lg] rejectGiftReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
