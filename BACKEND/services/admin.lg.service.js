/**
 * services/admin.lg.service.js
 *
 * Admin extension for Localgifts (brief §10) — bolts LG-specific panels onto
 * the existing LC Admin rather than a separate admin app. Mirrors
 * admin.passes.service.js's paginated-list + live-status conventions.
 */

import { getDeliveryJourney } from './lg.homeDelivery.service.js';
import { confirmGiftTranslations, TRANSLATION_MESSAGES } from './giftTranslation.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS, GIFT_STATUS, GIFT_TYPE, validateGiftForPublish } from '../constants/localgifts.js';
import { isReferenceValueVerified, validateReferenceValue } from '../constants/voucher.js';
import { executeRefund } from './lg.refund.service.js';
import { correctDelivery, notifyDeliveryFailedSender } from './lg.delivery.service.js';
import { ACTOR_TYPE, AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { logAuditEvent } from './audit.service.js';
import { getGiftPaymentRow, getCheckoutIntent } from './lg.checkout.service.js';
import { getLocationPartnerId } from './lg.webhook.service.js';
import { processPaidLgGiftPurchase } from '../controllers/lg.webhook.controller.js';
import { deriveDeliveryStatus, withDeliveryStatus } from './lg.deliveryStatus.js';
import { withOrderStatuses, applyPaymentFilter, applyRedemptionFilter } from './lg.orderStatus.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

import { getCanonicalLgFinancialOverview } from './lg.financial.service.js';
import { assertGiftClassified, CLASSIFICATION_MESSAGE } from './giftClassification.service.js';

// ─── Financial Overview (Critical Blocker #1) ─────────────────────────────────

/**
 * Authoritative financial summary for Admin LG dashboard.
 * Delegates to getCanonicalLgFinancialOverview — ensuring Admin and Business
 * show the EXACT same numbers with zero calculation drift.
 */
export async function getLgFinancialOverview({ location_id } = {}) {
  // No extra aliasing here on purpose — `metrics` already carries the real
  // `outstanding_balance_cents` (unredeemed balance on active gifts). An
  // earlier version of this function added a same-named-sounding
  // `outstanding_cents` that actually aliased `payable_cents` (the opposite
  // concept — money already earned and ready to pay out) — unused by any
  // frontend, removed rather than left as a live trap for a future caller.
  return getCanonicalLgFinancialOverview({ locationId: location_id });
}


// ─── Gift templates (cross-location) ───────────────────────────────────────────

export async function listGiftTemplates({ location_id, status, search, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('gifts')
    .select('id, type, title_nl, title_en, category, price_cents, value_cents, status, quantity_limit, quantity_sold, created_at, location:locations(id, name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (location_id) query = query.eq('location_id', location_id);
  if (status) query = query.eq('status', status);
  if (search) query = query.or(`title_nl.ilike.%${search}%,title_en.ilike.%${search}%`);

  const { data, error, count } = await query;
  if (error) throw error;
  return { gifts: data ?? [], page, limit, total: count ?? 0 };
}

// ─── Gift instances (purchases) ────────────────────────────────────────────────

const INSTANCE_LIST_FIELDS = `
  id, gift_id_public, type, status, is_gift, buyer_email, recipient_email,
  price_paid_cents, refunded_amount_cents, balance_cents, delivery_mode, delivered_at, delivery_attempts,
  scheduled_at, schedule_cancelled_at, revealed_at, recipient_email_message_id,
  created_at, location:locations(id, name), gift:gifts(title_nl, title_en),
  payment:payments!gift_instances_payment_id_fkey(status)
`;

export async function listInstances({ status, payment_status, redemption_status, location_id, is_gift, search, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('gift_instances')
    .select(INSTANCE_LIST_FIELDS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status) query = query.eq('status', status);
  query = applyPaymentFilter(query, payment_status);
  query = applyRedemptionFilter(query, redemption_status);
  if (location_id) query = query.eq('location_id', location_id);
  if (is_gift !== undefined) query = query.eq('is_gift', is_gift);
  if (search) query = query.or(`buyer_email.ilike.%${search}%,recipient_email.ilike.%${search}%,gift_id_public.ilike.%${search}%`);

  const { data, error, count } = await query;
  if (error) throw error;
  return { instances: (data ?? []).map((row) => withOrderStatuses(withDeliveryStatus(row))), page, limit, total: count ?? 0 };
}

export async function getInstanceById(id) {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      *,
      location:locations(id, name),
      gift:gifts(title_nl, title_en, category, type),
      payment:payments!gift_instances_payment_id_fkey(id, mollie_payment_id, status, amount_cents, checkout_intent_id, paid_at)
    `)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!instance) return null;

  const [{ data: redemptions }, { data: review }, { data: checkoutIntent }, { data: deliveryLog }, { data: auditLog }, { data: scheduleHistory }, { data: refundAttempts }] = await Promise.all([
    supabaseAdmin
      .from('gift_redemptions')
      .select('id, amount_cents, balance_before_cents, balance_after_cents, result, reject_reason, device, redeemed_at')
      .eq('gift_instance_id', id)
      .order('redeemed_at', { ascending: false }),
    supabaseAdmin
      .from('gift_reviews')
      .select('price_quality_rating, category_quality_rating, service_rating, overall_rating, would_recommend, submitted_at, invite_sent_at')
      .eq('gift_instance_id', id)
      .maybeSingle(),
    // UXUI pack §9/§11 — admin's own instance detail had no visibility into
    // the service/video fee breakdown at all (only `payment.amount_cents`,
    // the opaque total). A separate query, not a nested Supabase join —
    // matches this function's own existing pattern for redemptions/review
    // above, and avoids depending on the FK's auto-generated constraint
    // name for a 3-column lookup used in exactly one place.
    instance.payment?.checkout_intent_id
      ? supabaseAdmin
          .from('lg_checkout_intents')
          .select('service_fee_cents, video_fee_cents')
          .eq('id', instance.payment.checkout_intent_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Admin Gift Journey - every real send/resend attempt, and the audit trail for this Gift.
    supabaseAdmin
      .from('gift_delivery_attempts')
      .select('id, recipient_email, previous_email, status, error_message, created_at')
      .eq('gift_instance_id', id)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('audit_events')
      .select('id, created_at, action, actor_type, actor_id, reason, metadata')
      .eq('entity_type', ENTITY_TYPE.GIFT_INSTANCE)
      .eq('entity_id', id)
      .order('created_at', { ascending: false })
      .limit(100),
    // LocalGifts 1.0 section 8/14: every modified or cancelled delivery (who, when, from -> to).
    supabaseAdmin
      .from('gift_schedule_history')
      .select('*')
      .eq('gift_instance_id', id)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('gift_refund_attempts')
      .select('id, amount_cents, status, mollie_refund_id, actor_type, reason, error_message, resolved_by, resolution_reason, created_at, resolved_at')
      .eq('gift_instance_id', id)
      .order('created_at', { ascending: false }),
  ]);

  // Voucher 1.0: Admin works with the Gift-ID. The private code and QR token have no reason to leave the backend here.
  const { gift_code: _giftCode, redemption_token: _redemptionToken, ...safeInstance } = instance;

  return {
    ...withOrderStatuses(withDeliveryStatus(safeInstance)),
    refund_attempts: refundAttempts ?? [],
    schedule_history: scheduleHistory ?? [],
    delivery_attempts_log: deliveryLog ?? [],
    audit_log: auditLog ?? [],
    redemptions: redemptions ?? [],
    review: review ?? null,
    service_fee_cents: checkoutIntent?.service_fee_cents ?? null,
    video_fee_cents: checkoutIntent?.video_fee_cents ?? null,
    // A3 + A4: Home Delivery order attempts with their committed events (Admin: full details, read-only)
    delivery_orders: await getDeliveryJourney(id, { includePrivate: true }).catch(() => []),
  };
}

// ─── Delivery resend (brief §6, extended Phase 4 TASK 12) ──────────────────

/**
 * Thin wrapper over the shared correctDelivery core (services/
 * lg.delivery.service.js), same "resolve who/delegate" split TASK 7
 * established for refundInstance below. The admin path has no
 * partner-scoped actor — actorId/actorType default to a bare ADMIN actor
 * with no profile id, same posture refundInstance already uses.
 *
 * PREVIOUSLY (before this task) this function only worked on
 * `delivery_failed` instances, always resent to the existing address, and
 * kept no history — see db/migrations/127_gift_delivery_attempts.sql's doc
 * comment for the full gap list TASK 12 closes.
 *
 * Direct user request — `recipientEmail` is now a real optional param
 * (previously hardcoded `null` here even though `correctDelivery` itself
 * always supported it): an admin correcting a typo'd address before
 * resending needed this passed through, not just the merchant path.
 */
export async function resendDelivery(instanceId, recipientEmail, actor = {}) {
  return correctDelivery(instanceId, {
    recipientEmail: recipientEmail || null,
    actorId: actor.actorId ?? null,
    actorType: actor.actorType ?? ACTOR_TYPE.ADMIN,
  });
}

/**
 * Direct user request — a real "Notify sender" action alongside resend: the
 * admin can alert the original buyer that delivery to their recipient
 * failed, distinct from resending to the recipient itself.
 */
export async function notifySender(instanceId) {
  return notifyDeliveryFailedSender(instanceId);
}

// ─── Refund ─────────────────────────────────────────────────────────────────
// Phase 3, TASK 7 — the Mollie-call/DB-write/audit-log sequence itself now
// lives in services/lg.refund.service.js:executeRefund, shared with the
// merchant refund path (services/business.lg.refund.service.js). This is
// now a thin wrapper: resolve the admin actor, delegate.
//
// Two real fixes made to the PREVIOUS version of this function, both
// found during this task's investigation, not assumed:
//   1. It had NO audit logging at all — Task 4 pre-defined `refund_issued`
//      specifically anticipating this endpoint but never wired it.
//   2. Its eligibility check used GIFT_INSTANCE_TERMINAL_STATUSES, which
//      does NOT include PARTIALLY_REDEEMED — confirmed directly from
//      constants/localgifts.js's actual contents (not assumed from the
//      name) — meaning a partially-redeemed Value gift could previously be
//      refunded here, directly contradicting spec §7.3's "Partially
//      redeemed Value | Any role | Blocked" row. Both fixed by routing
//      through executeRefund's REFUND_ELIGIBLE_STATUSES check instead
//      (see constants/localgifts.js for why that's a separate constant
//      from GIFT_INSTANCE_TERMINAL_STATUSES, not a modification to it).
export async function refundInstance(instanceId, actor = {}) {
  return executeRefund(instanceId, {
    actorId: actor.actorId ?? null,
    actorType: actor.actorType ?? ACTOR_TYPE.ADMIN,
    reason: actor.reason ?? null,
    amountCents: actor.amountCents ?? null,
  });
}

export { reconcileRefund, releaseRefundLock, retryRefund } from './lg.refund.service.js';

// ─── Offer t.w.v. verification (Voucher 1.0) ────────────────────────────────

/**
 * Admin confirms, or corrects, the value an Offer's card colour is derived from. One step for both review flows. Gifts already sold are
 * not affected: each holds the value frozen at its own purchase.
 */
export async function verifyGiftReferenceValue(giftId, referenceValueCents, adminId) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .select('id, type, price_cents, reference_value_cents, location:locations(partner_id)')
    .eq('id', giftId)
    .maybeSingle();
  if (error) throw error;
  if (!gift) return { error: 'not_found' };
  if (gift.type !== GIFT_TYPE.OFFER) return { error: 'not_an_offer', message: 'Only an Offer has a t.w.v.' };

  const cents = Number(referenceValueCents);
  const issue = validateReferenceValue(cents, gift.price_cents);
  if (issue) return { error: 'invalid_reference_value', message: issue };

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('gifts')
    .update({ reference_value_cents: cents, reference_value_verified_at: new Date().toISOString(), reference_value_verified_by: adminId })
    .eq('id', giftId)
    .select('id, type, price_cents, reference_value_cents, reference_value_verified_at')
    .single();
  if (updateErr) throw updateErr;

  if (gift.location?.partner_id) {
    await logAuditEvent({
      partnerId: gift.location.partner_id,
      entityType: ENTITY_TYPE.GIFT,
      entityId: giftId,
      action: AUDIT_ACTION.GIFT_REFERENCE_VALUE_VERIFIED,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { previous_cents: gift.reference_value_cents ?? null, verified_cents: cents },
    });
  }
  return { gift: updated };
}

export async function clearGiftReferenceVerification(giftId, adminId) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .select('id, reference_value_cents, location:locations(partner_id)')
    .eq('id', giftId)
    .maybeSingle();
  if (error) throw error;
  if (!gift) return { error: 'not_found' };

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('gifts')
    .update({ reference_value_verified_at: null, reference_value_verified_by: null })
    .eq('id', giftId)
    .select('id, type, price_cents, reference_value_cents, reference_value_verified_at')
    .single();
  if (updateErr) throw updateErr;

  if (gift.location?.partner_id) {
    await logAuditEvent({
      partnerId: gift.location.partner_id,
      entityType: ENTITY_TYPE.GIFT,
      entityId: giftId,
      action: AUDIT_ACTION.GIFT_REFERENCE_VALUE_UNVERIFIED,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { reference_value_cents: gift.reference_value_cents ?? null },
    });
  }
  return { gift: updated };
}

// ─── Attention feed (brief §10) ────────────────────────────────────────────────

// ─── Deliveries monitor (LocalGifts 1.0 section 14: monitor scheduled jobs, view failures, audit modified or cancelled deliveries) ──────

/** A scheduled delivery this long past its time and still waiting means the delivery job is not picking it up. */
const OVERDUE_MINUTES = 15;
const DELIVERY_VIEWS = ['upcoming', 'overdue', 'failed', 'cancelled', 'recent'];
const DELIVERY_FIELDS = `
  id, status, delivery_mode, scheduled_at, delivered_at, schedule_cancelled_at, revealed_at, recipient_email_message_id,
  delivery_attempts, delivery_last_error, recipient_name, recipient_email, buyer_email, created_at, updated_at,
  location:locations(id, name), gift:gifts(title_nl, title_en)
`;

export async function listDeliveries({ view = 'upcoming', page = 1, limit = 25 } = {}) {
  if (!DELIVERY_VIEWS.includes(view)) throw serviceError('invalid_view', `view must be one of: ${DELIVERY_VIEWS.join(', ')}`);
  const overdueBefore = new Date(Date.now() - OVERDUE_MINUTES * 60 * 1000).toISOString();
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const base = () => supabaseAdmin.from('gift_instances').select('id', { count: 'exact', head: true }).eq('is_gift', true);
  const filters = {
    upcoming: (q) => q.eq('status', 'scheduled').is('schedule_cancelled_at', null),
    overdue: (q) => q.eq('status', 'scheduled').is('schedule_cancelled_at', null).lt('scheduled_at', overdueBefore),
    failed: (q) => q.eq('status', 'delivery_failed'),
    cancelled: (q) => q.eq('status', 'scheduled').not('schedule_cancelled_at', 'is', null).gte('updated_at', since30d),
    recent: (q) => q.in('delivery_mode', ['now', 'scheduled', 'share']).gte('created_at', since30d),
  };
  const countOf = async (v) => { const { count, error } = await filters[v](base()); if (error) throw error; return count ?? 0; };
  const [upcoming, overdue, failed, cancelled] = await Promise.all(['upcoming', 'overdue', 'failed', 'cancelled'].map(countOf));

  const from = (page - 1) * limit;
  let query = supabaseAdmin.from('gift_instances').select(DELIVERY_FIELDS, { count: 'exact' }).eq('is_gift', true);
  query = filters[view](query);
  query = view === 'upcoming' || view === 'overdue' ? query.order('scheduled_at', { ascending: true }) : query.order('updated_at', { ascending: false });
  const { data, error, count } = await query.range(from, from + limit - 1);
  if (error) throw error;
  const now = Date.now();
  return {
    view, page, limit, total: count ?? 0,
    summary: { upcoming, overdue, failed, cancelled_30d: cancelled },
    overdue_after_minutes: OVERDUE_MINUTES,
    deliveries: (data ?? []).map((row) => ({
      ...withDeliveryStatus(row, now),
      overdue: row.status === 'scheduled' && !row.schedule_cancelled_at && Date.parse(row.scheduled_at) < now - OVERDUE_MINUTES * 60 * 1000,
    })),
  };
}

export async function getAttentionFeed() {
  const [
    { data: paymentIssues },
    { data: deliveryFailed },
    { data: rejectedRedemptions },
    { data: stuckLgPayments },
    { data: refundLocks },
  ] = await Promise.all([
    supabaseAdmin
      .from('payments')
      .select('id, customer_email, status, amount_cents, created_at')
      .eq('product', 'lg_gift')
      .in('status', ['failed', 'canceled', 'expired'])
      .order('created_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, recipient_email, delivery_attempts, delivery_last_error, location:locations(name)')
      .eq('status', GIFT_INSTANCE_STATUS.DELIVERY_FAILED)
      .order('updated_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('gift_redemptions')
      .select('id, gift_instance_id, reject_reason, redeemed_at, location:locations(name)')
      .eq('result', 'rejected')
      .order('redeemed_at', { ascending: false })
      .limit(50),
    // Pre-launch QA fix (point 30, "Post-payment failure recovery") —
    // migration 156. A Mollie-confirmed-paid LG payment whose post-payment
    // processing threw (gift-instance creation failed) — genuinely stuck
    // at 'pending' with money already moved and nothing to show for it
    // until now. `gift_instance_id IS NULL` is the real safety check: once
    // a retry succeeds, updateGiftPaymentPaid sets both status='paid' AND
    // this FK together, so a row can never simultaneously look "stuck" and
    // "already resolved."
    supabaseAdmin
      .from('payments')
      .select('id, customer_email, amount_cents, lg_processing_error, lg_processing_failed_at, lg_processing_attempts, created_at')
      .eq('product', 'lg_gift')
      .eq('status', 'pending')
      .is('gift_instance_id', null)
      .not('lg_processing_failed_at', 'is', null)
      .order('lg_processing_failed_at', { ascending: false })
      .limit(50),
    // Voucher 1.0: a refund that is open. A failed one needs Admin; a pending one needs a look only if Mollie stays silent.
    supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, refund_lock, refund_locked_at, location:locations(name), gift:gifts(title_nl, title_en)')
      .not('refund_lock', 'is', null)
      .order('refund_locked_at', { ascending: true })
      .limit(50),
  ]);

  return {
    payment_issues: paymentIssues ?? [],
    delivery_failed: deliveryFailed ?? [],
    rejected_redemptions: rejectedRedemptions ?? [],
    stuck_lg_payments: stuckLgPayments ?? [],
    refund_locks: refundLocks ?? [],
  };
}

/**
 * Pre-launch QA fix (point 30, "Post-payment failure recovery") — the real
 * manual recovery action Admin's Attention feed above surfaces a need for.
 * Re-runs the EXACT SAME processing function the original webhook call
 * used (controllers/lg.webhook.controller.js:processPaidLgGiftPurchase) —
 * one implementation, not a second copy that could drift — against a
 * freshly re-fetched payment row and checkout intent.
 *
 * Real safety checks, not a blind re-run: only a payment genuinely marked
 * stuck (a real `lg_processing_failed_at`) with no gift_instance already
 * linked can be retried — protects against double-processing a payment
 * that actually succeeded between when the feed was loaded and when the
 * admin clicked Retry (a real, if narrow, race this guards against).
 */
export async function retryStuckLgPayment(paymentRowId, adminId) {
  const paymentRow = await getGiftPaymentRow(paymentRowId);
  if (!paymentRow) return { error: 'not_found' };
  // Checked BEFORE the status check below — once a retry succeeds,
  // status flips to 'paid' (no longer 'pending'), which would otherwise
  // make a genuinely-already-resolved payment look like "not stuck"
  // instead of the more specific, correct "already resolved."
  if (paymentRow.gift_instance_id) return { error: 'already_resolved' };
  if (paymentRow.product !== 'lg_gift' || paymentRow.status !== 'pending') return { error: 'not_stuck' };
  if (!paymentRow.lg_processing_failed_at) return { error: 'not_stuck' };

  const intentId = paymentRow.checkout_intent_id;
  const intent = intentId ? await getCheckoutIntent(intentId) : null;
  if (!intent) return { error: 'intent_not_found' };

  const result = await processPaidLgGiftPurchase(paymentRow, intent, paymentRowId);

  if (result.ok) {
    // audit_events.partner_id is NOT NULL (confirmed elsewhere in this
    // codebase) — resolved from the real selling location's owner, same
    // as every other LG audit call site, rather than a null that would
    // just fail the insert silently.
    const partnerId = await getLocationPartnerId(result.instance.location_id);
    if (partnerId) {
      await logAuditEvent({
        partnerId,
        entityType: ENTITY_TYPE.GIFT_INSTANCE,
        entityId: result.instance.id,
        action: AUDIT_ACTION.LG_PAYMENT_PROCESSING_RETRIED,
        actorId: adminId,
        actorType: ACTOR_TYPE.ADMIN,
        metadata: { paymentRowId, attempts: paymentRow.lg_processing_attempts },
      }).catch((err) => console.error('[admin.lg] Failed to log LG_PAYMENT_PROCESSING_RETRIED audit event (non-fatal, retry itself already succeeded):', err.message));
    }
    return { ok: true, giftInstanceId: result.instance.id };
  }
  return { error: 'retry_failed', message: result.error };
}

// ─── Reviews ────────────────────────────────────────────────────────────────

export async function listReviews({ location_id, submitted, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('gift_reviews')
    .select(`
      id, price_quality_rating, category_quality_rating, service_rating, overall_rating,
      would_recommend, comment, submitted_at, invite_sent_at,
      hidden_at, hidden_by, hidden_reason,
      location:locations(id, name),
      gift_instance:gift_instances(gift_id_public, gift:gifts(title_nl, title_en))
    `, { count: 'exact' })
    .order('invite_sent_at', { ascending: false, nullsFirst: false }) // an invite still waiting for its delay has no date yet
    .range(from, to);

  if (location_id) query = query.eq('location_id', location_id);
  if (submitted !== undefined) {
    query = submitted ? query.not('submitted_at', 'is', null) : query.is('submitted_at', null);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { reviews: data ?? [], page, limit, total: count ?? 0 };
}

/**
 * Point 42 ("Review attribution + moderation") — Admin handling of obvious
 * abuse/spam. Hides (never deletes — see migration 154's own header
 * comment for why) a submitted review from every customer/merchant-facing
 * reader (lg.public.service.js's rating aggregates + written-reviews list,
 * business.lg.reviews.service.js's merchant Reviews list/aggregate) while
 * keeping it visible, flagged, and reversible in Admin's own list above.
 * `reason` is required — same "a moderation action needs a real reason"
 * posture this codebase already applies to Reject/Request-changes
 * (admin.partners.service.js) and Gift Review reject above.
 */
export async function hideReview(id, adminId, reason) {
  if (!reason || !reason.trim()) return { error: 'reason_required' };

  const { data: review, error: rErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('id, location_id, submitted_at, hidden_at, location:locations(partner_id)')
    .eq('id', id)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!review) return { error: 'not_found' };
  if (!review.submitted_at) return { error: 'not_submitted' };
  if (review.hidden_at) return { error: 'already_hidden' };

  const now = new Date().toISOString();
  const { data: updated, error: updErr } = await supabaseAdmin
    .from('gift_reviews')
    .update({ hidden_at: now, hidden_by: adminId, hidden_reason: reason.trim() })
    .eq('id', id)
    .is('hidden_at', null) // race guard, same pattern lg.review.service.js's submitted_at check uses
    .select('id, hidden_at, hidden_by, hidden_reason')
    .maybeSingle();
  if (updErr) throw updErr;
  if (!updated) return { error: 'already_hidden' };

  if (review.location?.partner_id) {
    await logAuditEvent({
      partnerId: review.location.partner_id,
      entityType: ENTITY_TYPE.CUSTOMER_REVIEW,
      entityId: id,
      action: AUDIT_ACTION.CUSTOMER_REVIEW_HIDDEN,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { reason: reason.trim(), locationId: review.location_id },
    });
  }

  return { review: updated };
}

export async function unhideReview(id, adminId) {
  const { data: review, error: rErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('id, location_id, hidden_at, location:locations(partner_id)')
    .eq('id', id)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!review) return { error: 'not_found' };
  if (!review.hidden_at) return { error: 'not_hidden' };

  const { data: updated, error: updErr } = await supabaseAdmin
    .from('gift_reviews')
    .update({ hidden_at: null, hidden_by: null, hidden_reason: null })
    .eq('id', id)
    .not('hidden_at', 'is', null)
    .select('id')
    .maybeSingle();
  if (updErr) throw updErr;
  if (!updated) return { error: 'not_hidden' };

  if (review.location?.partner_id) {
    await logAuditEvent({
      partnerId: review.location.partner_id,
      entityType: ENTITY_TYPE.CUSTOMER_REVIEW,
      entityId: id,
      action: AUDIT_ACTION.CUSTOMER_REVIEW_UNHIDDEN,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { locationId: review.location_id },
    });
  }

  return { review: updated };
}

// ─── Gift Reviews (TASK 37, Phase 8 part 4) — per-Gift review AFTER onboarding ──
// The `gift_review_requests` table (TASK 35's migration, unused until now) —
// a Gift-level review queue, distinct from TASK 36's business-level
// verification (Partners area). Not to be confused with `gift_reviews`
// above (customer post-use ratings, a completely different table/concern).

const REFERENCE_VALUE_UNVERIFIED_MESSAGE = 'This Offer cannot be published yet: verify its t.w.v. first.';

const GIFT_REVIEW_FIELDS = `
  id, gift_id, partner_id, location_id, status, note, escalation_reason, resolved_by, resolved_at, requested_at, created_at,
  gift:gifts(id, type, title_nl, title_en, description_nl, description_en, category, price_cents, value_cents, reference_value_cents, reference_value_verified_at, offer_conditions_nl, offer_conditions_en, status),
  location:locations(id, name),
  partner:partners(id, name, onboarding_status)
`;

export async function listGiftReviews({ status, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('gift_review_requests')
    .select(GIFT_REVIEW_FIELDS, { count: 'exact' })
    .order('requested_at', { ascending: false })
    .range(from, to);

  if (status) query = query.eq('status', status);

  let { data, error, count } = await query;
  if (error) throw error;
  // "Toon waarde op de cadeaubon" (migration 242): read separately so the queue keeps working before the column exists (then: off)
  const giftIds = [...new Set((data ?? []).map((r) => r.gift?.id).filter(Boolean))];
  if (giftIds.length) {
    const { data: flags, error: flagErr } = await supabaseAdmin.from('gifts').select('id, show_value_on_voucher').in('id', giftIds);
    const byId = new Map((flagErr ? [] : flags ?? []).map((g) => [g.id, g.show_value_on_voucher === true]));
    data = data.map((r) => (r.gift ? { ...r, gift: { ...r.gift, show_value_on_voucher: byId.get(r.gift.id) ?? false } } : r));
  }
  return { reviews: data ?? [], page, limit, total: count ?? 0 };
}

/**
 * POST .../gift-reviews/:id/approve — flips `gifts.status` to 'published',
 * review row -> 'approved'. Reuses validateGiftForPublish as a real safety
 * check before flipping (same pattern TASK 38 already established for the
 * onboarding Gift's own auto-publish) — not a blind UPDATE.
 */
export async function approveGiftReview(id, adminId, { translationsConfirmed = false } = {}) {
  const { data: reviewRow, error: rErr } = await supabaseAdmin
    .from('gift_review_requests')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!reviewRow) return { error: 'not_found' };
  if (reviewRow.status !== 'pending') return { error: 'invalid_status' };

  const { data: gift, error: gErr } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', reviewRow.gift_id)
    .maybeSingle();
  if (gErr) throw gErr;
  if (!gift) return { error: 'gift_not_found' };


  // Admin cleanup (client review 2023-10-26, Admin 1.0 G2): a Gift can only go
  // live under a LIVE business. The first Gift is reviewed with the business
  // (Business reviews); this per-Gift queue is for businesses that already are.
  const { data: partnerRow, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', reviewRow.partner_id)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (partnerRow?.onboarding_status !== 'live') {
    return { error: 'business_not_live', message: 'This Gift cannot be published yet: its business is not LIVE. Activate the business first (Business reviews).' };
  }

  const giftIssue = validateGiftForPublish(gift);
  if (giftIssue) return { error: 'gift_incomplete', message: giftIssue };

  // Voucher 1.0: an Offer's card colour comes from its verified t.w.v.; without one it is not published (spec section 3).
  if (gift.type === GIFT_TYPE.OFFER && !isReferenceValueVerified(gift)) {
    return { error: 'reference_value_unverified', message: REFERENCE_VALUE_UNVERIFIED_MESSAGE };
  }

  // Simplified gift mapping: Admin classifies the Gift during review; no approval without at least one active category.
  if (!(await assertGiftClassified(gift.id)).ok) return { error: 'gift_not_classified', message: CLASSIFICATION_MESSAGE };

  // A5 (checked last, so the existing checks still report first): Gift text complete in NL + EN and confirmed by Admin.
  const tr = await confirmGiftTranslations(gift.id, { confirmed: translationsConfirmed, adminId });
  if (!tr.ok) return { error: tr.error, missing: tr.missing ?? [], message: TRANSLATION_MESSAGES[tr.error] };

  const { error: publishErr } = await supabaseAdmin
    .from('gifts')
    .update({ status: GIFT_STATUS.PUBLISHED })
    .eq('id', gift.id);
  if (publishErr) throw publishErr;

  const now = new Date().toISOString();
  const { data: updated, error: updErr } = await supabaseAdmin
    .from('gift_review_requests')
    .update({ status: 'approved', resolved_by: adminId, resolved_at: now })
    .eq('id', id)
    .select(GIFT_REVIEW_FIELDS)
    .single();
  if (updErr) throw updErr;

  // Onboarding Admin (Track 04, TASK 6) — closes a real, confirmed gap:
  // this action previously wrote no audit_events row at all. `entity_id` is
  // the review row's own id (same convention TASK 1's onboarding actions
  // use for `partner_onboarding_reviews`) — `reviewRevision` is omitted, a
  // real, accepted difference from that other review type: a
  // `gift_review_requests` row is its own one-shot review with no
  // resubmit-increments-a-counter model, so there's no revision number to
  // carry here.
  await logAuditEvent({
    partnerId: reviewRow.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: reviewRow.id,
    action: AUDIT_ACTION.GIFT_REVIEW_APPROVED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { previousStatus: 'pending', newStatus: 'approved', giftId: reviewRow.gift_id },
  });

  return { reviewRequest: updated };
}

/**
 * POST .../gift-reviews/:id/reject — body { note } (required — the
 * merchant's only signal for what to fix). Gift stays 'draft' (never
 * touched here at all — it was already left in draft by
 * business.lg.service.js:checkGiftReviewGate when the request was
 * created), review row -> 'rejected' with the note.
 */
export async function rejectGiftReview(id, adminId, note) {
  if (!note || !note.trim()) return { error: 'note_required' };

  const { data: reviewRow, error: rErr } = await supabaseAdmin
    .from('gift_review_requests')
    .select('id, status, partner_id, gift_id')
    .eq('id', id)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!reviewRow) return { error: 'not_found' };
  if (reviewRow.status !== 'pending') return { error: 'invalid_status' };

  const now = new Date().toISOString();
  const { data: updated, error: updErr } = await supabaseAdmin
    .from('gift_review_requests')
    .update({ status: 'rejected', note: note.trim(), resolved_by: adminId, resolved_at: now })
    .eq('id', id)
    .select(GIFT_REVIEW_FIELDS)
    .single();
  if (updErr) throw updErr;

  // Onboarding Admin (Track 04, TASK 6) — see approveGiftReview's own doc
  // comment above for the full reasoning (same shape, `reason` carries the
  // required note here since one always exists for a rejection).
  await logAuditEvent({
    partnerId: reviewRow.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: reviewRow.id,
    action: AUDIT_ACTION.GIFT_REVIEW_REJECTED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note.trim(),
    metadata: { previousStatus: 'pending', newStatus: 'rejected', giftId: reviewRow.gift_id },
  });

  return { reviewRequest: updated };
}
