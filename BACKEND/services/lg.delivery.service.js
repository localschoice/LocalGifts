/**
 * services/lg.delivery.service.js
 *
 * Data layer for the scheduled-delivery cron job (jobs/lgScheduledDelivery.js).
 * Handles "Schedule Delivery" gifts (brief §6) — instances created 'scheduled'
 * at purchase time, delivered automatically once scheduled_at is due.
 *
 * Also owns `correctDelivery()` (Phase 4, TASK 12) — real delivery
 * resend/correction, replacing the old admin.lg.service.js:resendDelivery
 * (kept there only as a thin wrapper now, mirroring the refund shared-core
 * pattern from Phase 3: services/lg.refund.service.js:executeRefund is
 * called by both the admin and merchant paths; correctDelivery here is the
 * same shape). Put here rather than a new file because this file already
 * owns "an instance's delivery moved forward" concerns
 * (markGiftInstanceDelivered) — a correction/resend is the same concern
 * (send the reveal email, record the outcome), just triggered manually
 * instead of by the scheduled-delivery cron.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS, DELIVERY_CORRECTABLE_STATUSES } from '../constants/localgifts.js';
import { computeGiftExpiry } from './lg.webhook.service.js';
import { sendLgGiftReceivedEmail, sendLgDeliveryFailedBuyerAlertEmail } from '../lib/email.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * Fetches all 'scheduled' gift instances whose scheduled_at is now due,
 * joined with the fields needed to send the recipient reveal email and
 * compute expiry (gift template validity + buyer locale).
 *
 * ⚠️ TASK 28: also excludes any instance the buyer has cancelled
 * (`schedule_cancelled_at IS NOT NULL`, migration 133) — the customer-
 * facing Cancel action (services/lg.customer.service.js:
 * cancelScheduledGivenGift) deliberately leaves `status` at 'scheduled'
 * (§9: cancelling never sets IssuedGift.status = cancelled, and the Gift
 * stays reschedulable), so this exclusion is the ONE place that actually
 * stops the cron from delivering a cancelled-but-still-'scheduled' row.
 *
 * @returns {Promise<object[]>}
 */
/** Review #6 — a failed scheduled send is retried automatically this many times in total. */
export const MAX_SCHEDULED_DELIVERY_ATTEMPTS = 3;
/** Wait between automatic retries of a failed scheduled send. */
const RETRY_BACKOFF_MS = Number(process.env.LG_DELIVERY_RETRY_BACKOFF_MS ?? 15 * 60 * 1000);
/**
 * A row touched this recently is skipped — it was just claimed by another
 * (possibly still-running) invocation of the job. The claim itself bumps
 * `updated_at` (trigger), so this is the lease that stops overlapping cron
 * runs from sending the same gift twice. A run that crashed mid-send simply
 * becomes eligible again once the lease lapses.
 */
const CLAIM_LEASE_MS = Number(process.env.LG_DELIVERY_CLAIM_LEASE_MS ?? 3 * 60 * 1000);

const DUE_SELECT = `
  id,
  status,
  secure_token,
  sender_name,
  buyer_name,
  recipient_name,
  recipient_email,
  occasion,
  scheduled_at,
  delivery_attempts,
  gift:gifts(title_nl, title_en, validity_days, end_date),
  payment:payments!gift_instances_payment_id_fkey(locale)
`;

export async function getDueScheduledInstances() {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const leaseCutoff = new Date(now - CLAIM_LEASE_MS).toISOString();
  const retryCutoff = new Date(now - RETRY_BACKOFF_MS).toISOString();

  // Scheduled and due — no business/admin action is involved at any point.
  const dueQuery = supabaseAdmin
    .from('gift_instances')
    .select(DUE_SELECT)
    .eq('status', GIFT_INSTANCE_STATUS.SCHEDULED)
    .is('schedule_cancelled_at', null)
    .is('refund_lock', null) // W02/A2: a Gift being refunded must not land in an inbox as a fresh Gift
    .lte('scheduled_at', nowIso)
    // Never-claimed rows (attempts = 0) are protected from double-sends by
    // the claim compare-and-set alone, so they go out at their exact time;
    // the lease only guards a row a previous run already claimed.
    .or(`delivery_attempts.eq.0,updated_at.lte.${leaseCutoff}`);

  // Review #6 — a scheduled send whose email failed is retried automatically
  // (bounded, with backoff) instead of waiting for someone to press Resend.
  // Only delivery_mode='scheduled' rows: a failed immediate "Send Now" is
  // not this job's to retry.
  const retryQuery = supabaseAdmin
    .from('gift_instances')
    .select(DUE_SELECT)
    .eq('status', GIFT_INSTANCE_STATUS.DELIVERY_FAILED)
    .eq('delivery_mode', 'scheduled')
    .is('schedule_cancelled_at', null)
    .is('refund_lock', null)
    .lt('delivery_attempts', MAX_SCHEDULED_DELIVERY_ATTEMPTS)
    .lte('updated_at', retryCutoff);

  const [due, retry] = await Promise.all([dueQuery, retryQuery]);
  if (due.error) throw due.error;
  if (retry.error) throw retry.error;
  return [...(due.data ?? []), ...(retry.data ?? [])];
}

/**
 * Atomically claims one instance for sending. Compare-and-set on
 * (status, delivery_attempts): of any number of overlapping job runs that
 * read the same row, exactly one UPDATE matches. The status deliberately
 * STAYS 'scheduled' (or 'delivery_failed') while the email is in flight —
 * it only becomes 'delivered' after the send actually succeeded.
 *
 * @param {object} instance - a row from getDueScheduledInstances()
 * @returns {Promise<boolean>} true if this caller now owns the send
 */
export async function claimInstanceForDelivery(instance) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ delivery_attempts: (instance.delivery_attempts ?? 0) + 1 })
    .eq('id', instance.id)
    .eq('status', instance.status)
    .eq('delivery_attempts', instance.delivery_attempts ?? 0)
    .is('schedule_cancelled_at', null)
    .is('refund_lock', null)
    .select('id');
  if (error) throw error;
  return (data?.length ?? 0) === 1;
}

/**
 * Marks a scheduled gift instance as delivered — called only AFTER the email
 * really went out, so `delivered_at` is the true send time and the validity
 * clock (expires_at) starts then, not at the original scheduled_at. Also
 * clears any error left by an earlier failed attempt and records the Resend
 * message id used by the bounce webhook.
 *
 * @param {object} instance - a row from getDueScheduledInstances()
 * @param {string|null} [messageId]
 * @returns {Promise<void>}
 */
export async function markGiftInstanceDelivered(instance, messageId = null) {
  const now = new Date();
  const expiresAt = computeGiftExpiry(instance.gift, now);

  const { error } = await supabaseAdmin
    .from('gift_instances')
    .update({
      status: GIFT_INSTANCE_STATUS.DELIVERED,
      delivered_at: now.toISOString(),
      expires_at: expiresAt ? expiresAt.toISOString() : null,
      delivery_last_error: null,
      ...(messageId ? { recipient_email_message_id: messageId } : {}),
    })
    .eq('id', instance.id)
    // Never overwrite a state someone else moved it to meanwhile (e.g. a
    // refund or a customer cancel while the email was being sent).
    .eq('status', instance.status);

  if (error) throw error;
}

/** One gift_delivery_attempts history row for an automatic send (rule 40: every send/resend is recorded). */
export async function recordDeliveryAttempt(instance, { ok, errorMessage = null }) {
  const { error } = await supabaseAdmin.from('gift_delivery_attempts').insert({
    gift_instance_id: instance.id,
    recipient_email: instance.recipient_email,
    previous_email: null,
    status: ok ? 'sent' : 'failed',
    error_message: ok ? null : (errorMessage?.slice(0, 500) ?? null),
    corrected_by: null,
  });
  if (error) console.error('[lg.delivery] gift_delivery_attempts insert failed (non-fatal):', error.message);
}

// ─── Delivery correction / resend (Phase 4, TASK 12) ───────────────────────

/**
 * Fetches everything both status-eligibility checking and the correction
 * itself need, including the owning location's partner_id — same shape as
 * lg.refund.service.js:getInstanceForRefund, so the merchant-side ownership
 * check (services/business.lg.sales.service.js) can be written the same way.
 */
export async function getInstanceForDeliveryCorrection(instanceId) {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      id, status, is_gift, refund_lock, secure_token, sender_name, buyer_name, buyer_email, recipient_name, recipient_email, occasion,
      delivery_attempts, delivered_at, location_id, location:locations(partner_id),
      gift:gifts(title_nl, title_en), payment:payments!gift_instances_payment_id_fkey(locale)
    `)
    .eq('id', instanceId)
    .maybeSingle();

  if (error) throw error;
  return instance;
}

/**
 * Real delivery resend/correction (rules 38-40), replacing the old
 * admin-only `resendDelivery` (which only worked on `delivery_failed`,
 * always resent to the existing address, and kept no history — see
 * db/migrations/127_gift_delivery_attempts.sql's doc comment for the full
 * gap list this closes).
 *
 * Behavior:
 *   - `recipientEmail` omitted or unchanged -> plain resend to the existing
 *     address (rule 36's "resend delivery").
 *   - `recipientEmail` provided and different -> a correction (rule 38,
 *     Owner/Manager only — enforced by the CALLER, not here, same
 *     who's-asking/what-can-they-do split as executeRefund). The instance's
 *     `recipient_email` is updated and the previous address is preserved in
 *     the new gift_delivery_attempts row (rule 40).
 *   - Status gating uses DELIVERY_CORRECTABLE_STATUSES (constants/
 *     localgifts.js), deliberately wider than the old DELIVERY_FAILED-only
 *     check — see that constant's own doc comment for the full reasoning.
 *   - Rule 39 ("keep the IssuedGift valid while delivery is corrected"):
 *     status only ever advances to DELIVERED/DELIVERY_FAILED from an
 *     earlier state; a PARTIALLY_REDEEMED instance's status is left
 *     untouched by a correction/resend — it must stay
 *     PARTIALLY_REDEEMED, not regress to "just delivered", since real
 *     redemption progress already happened.
 *   - Every attempt (success or failure) writes exactly one
 *     gift_delivery_attempts row (rule 40 — "for every send/resend").
 *
 * @param {string} instanceId
 * @param {object} opts
 * @param {string|null} [opts.recipientEmail] - new address, if correcting
 * @param {string|null} opts.actorId - profiles.id of the acting Owner/Manager (null for a system/admin caller with no profile)
 * @param {string} opts.actorType - constants/auditEvents.js:ACTOR_TYPE
 * @param {string|null} [opts.partnerId] - for the audit trail; falls back to the instance's own location.partner_id
 * @param {boolean} [opts.resendOnly] - Refund & Resend spec (26 Nov 2026): the business "Cadeau opnieuw versturen". Same email to the
 *   original recipient only (recipientEmail is ignored), and nothing about the Gift changes except the send record: delivered_at and the
 *   status stay as they were (a failed delivery becomes delivered once this send works), and a failed resend keeps the last message id.
 * @returns {Promise<object>} the updated gift_instances row, plus `delivery_attempt_id`. A failed send throws with `deliveryAttemptId`.
 */
export async function correctDelivery(instanceId, { recipientEmail: requestedEmail, actorId, actorType, partnerId, resendOnly = false } = {}) {
  const recipientEmail = resendOnly ? null : requestedEmail;
  const instance = await getInstanceForDeliveryCorrection(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);

  if (!DELIVERY_CORRECTABLE_STATUSES.includes(instance.status)) {
    throw serviceError(
      'invalid_status',
      `Cannot correct/resend delivery for a gift with status "${instance.status}"`,
      409
    );
  }
  // W02: a Gift that is being refunded must not land in someone's inbox as a fresh Gift.
  if (instance.refund_lock) {
    throw serviceError('refund_locked', 'This Gift has a refund in progress, so it cannot be sent again.', 409);
  }
  if (!instance.is_gift) {
    throw serviceError('no_recipient', 'This instance was not purchased as a gift — there is no recipient to deliver to', 400);
  }

  const trimmedNewEmail = recipientEmail?.trim() || null;
  const previousEmail = instance.recipient_email;
  const isCorrection = Boolean(trimmedNewEmail && trimmedNewEmail !== previousEmail);
  const targetEmail = trimmedNewEmail || previousEmail;

  if (!targetEmail) {
    throw serviceError('no_recipient', 'This instance has no recipient_email to deliver to', 400);
  }

  const locale = instance.payment?.locale ?? 'nl';
  const attempts = instance.delivery_attempts ?? 0;
  // A correction on an already-past-redemption instance stays exactly
  // where it is (rule 39) — only ACTIVE/SCHEDULED/DELIVERED/DELIVERY_FAILED
  // ever transition here.
  const staysPut = instance.status === GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED;

  let sendError = null;
  let sendResult = null;
  try {
    sendResult = await sendLgGiftReceivedEmail({
      to: targetEmail,
      recipientName: instance.recipient_name,
      senderName: instance.sender_name ?? instance.buyer_name,
      secureToken: instance.secure_token,
      occasion: instance.occasion,
      locale,
    });
  } catch (emailErr) {
    sendError = emailErr;
  }

  const { data: attemptRow } = await supabaseAdmin.from('gift_delivery_attempts').insert({
    gift_instance_id: instanceId,
    recipient_email: targetEmail,
    previous_email: isCorrection ? previousEmail : null,
    status: sendError ? 'failed' : 'sent',
    error_message: sendError ? sendError.message?.slice(0, 500) ?? null : null,
    corrected_by: isCorrection ? (actorId ?? null) : null,
  }).select('id').maybeSingle();
  const deliveryAttemptId = attemptRow?.id ?? null;

  const updatePayload = {
    delivery_attempts: attempts + 1,
    delivery_last_error: sendError ? sendError.message?.slice(0, 500) ?? null : null,
    // Pre-launch QA fix (point 22) — capture the real Resend message id on
    // a successful (re)send so a later bounce webhook event can find this
    // instance; cleared on a failed send (nothing to correlate against).
    recipient_email_message_id: sendResult?.messageId ?? null,
  };
  if (isCorrection) updatePayload.recipient_email = targetEmail;
  if (resendOnly) {
    if (sendError) delete updatePayload.recipient_email_message_id;
    if (!sendError && instance.status === GIFT_INSTANCE_STATUS.DELIVERY_FAILED) updatePayload.status = GIFT_INSTANCE_STATUS.DELIVERED;
    if (!sendError && !instance.delivered_at) updatePayload.delivered_at = new Date().toISOString();
  } else if (!staysPut) {
    updatePayload.status = sendError ? GIFT_INSTANCE_STATUS.DELIVERY_FAILED : GIFT_INSTANCE_STATUS.DELIVERED;
    if (!sendError) updatePayload.delivered_at = new Date().toISOString();
  }

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('gift_instances')
    .update(updatePayload)
    .eq('id', instanceId)
    .select('id, status, recipient_email, delivered_at, delivery_attempts, delivery_last_error')
    .single();
  if (updateErr) throw updateErr;

  // Audit Logging — only for an actual correction (address genuinely
  // changed). A plain resend to the same address is a routine operational
  // action already fully captured in gift_delivery_attempts; it isn't the
  // "role change / security change"-adjacent protected action §11's
  // vocabulary is aimed at the way an address correction is.
  if (isCorrection) {
    const resolvedPartnerId = partnerId ?? instance.location?.partner_id ?? null;
    if (resolvedPartnerId) {
      await logAuditEvent({
        partnerId: resolvedPartnerId,
        entityType: ENTITY_TYPE.GIFT_INSTANCE,
        entityId: instanceId,
        action: AUDIT_ACTION.DELIVERY_CORRECTED,
        actorId: actorId ?? null,
        actorType,
        metadata: { old_email: previousEmail, new_email: targetEmail },
      });
    } else {
      console.error('[lg.delivery] No partnerId available to attribute audit_events row:', { instanceId });
    }
  }

  if (sendError) {
    const failure = serviceError('delivery_failed', `Delivery ${isCorrection ? 'correction' : 'resend'} failed: ${sendError.message}`, 502);
    failure.deliveryAttemptId = deliveryAttemptId;
    throw failure;
  }
  return { ...updated, delivery_attempt_id: deliveryAttemptId };
}

/**
 * Direct user request — admin's "Notify sender" action, real, distinct from
 * `correctDelivery` above: this alerts the BUYER (the one person who can
 * actually supply a corrected recipient address) that delivery to their
 * recipient failed, rather than resending to the recipient itself. Only
 * meaningful for a genuinely stuck instance — reuses `getInstanceForDelivery
 * Correction`'s own real ownership/data shape, not a second lookup.
 *
 * @param {string} instanceId
 * @returns {Promise<{ messageId: string }>}
 */
export async function notifyDeliveryFailedSender(instanceId) {
  const instance = await getInstanceForDeliveryCorrection(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);
  if (instance.status !== GIFT_INSTANCE_STATUS.DELIVERY_FAILED) {
    throw serviceError('invalid_status', `Cannot notify the sender for a gift with status "${instance.status}" — it isn't in a failed-delivery state`, 409);
  }
  if (!instance.buyer_email) {
    throw serviceError('no_buyer_email', 'This instance has no buyer_email to notify', 400);
  }

  const locale = instance.payment?.locale ?? 'nl';
  const title = locale === 'en' ? instance.gift?.title_en : instance.gift?.title_nl;

  // Deliberately NOT logged to `gift_delivery_attempts` — that table's own
  // migration doc comment defines it as "every real delivery send/resend
  // attempt" to the RECIPIENT; a sender notification is a different kind of
  // message to a different person, and recording it there would misrepresent
  // the recipient's own delivery history (e.g. "why does this show an
  // attempt to the buyer's address?").
  return sendLgDeliveryFailedBuyerAlertEmail({
    to: instance.buyer_email,
    buyerName: instance.buyer_name,
    giftTitle: title,
    recipientEmail: instance.recipient_email,
    locale,
  });
}
