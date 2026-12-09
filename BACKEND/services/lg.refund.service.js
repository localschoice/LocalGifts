/**
 * services/lg.refund.service.js
 *
 * Shared refund logic (Phase 3, TASK 7) — the one place the Mollie-call +
 * DB-write + audit-log sequence lives, called by BOTH the admin path
 * (services/admin.lg.service.js, extended to merchants here) and the
 * merchant path (services/business.lg.refund.service.js). Neither of
 * those two files duplicates this sequence — they resolve WHO is asking
 * and WHETHER they're allowed to act on this specific instance, then both
 * call `executeRefund` here. Same file-per-concern split TASK 3 used for
 * `lg.subscription.service.js` vs `lg.subscription.webhook.service.js`
 * (shared core logic, distinct callers).
 *
 * Eligibility check implements spec §7.3's table + rule 46 exactly — see
 * constants/localgifts.js:REFUND_ELIGIBLE_STATUSES for the full reasoning
 * on why this is a separate concept from GIFT_INSTANCE_TERMINAL_STATUSES.
 *
 * Voucher Strategy 1.0 (spec section 7): redemption is locked BEFORE Mollie is called. An attempt row records each refund, and
 * gift_instances.refund_lock holds pending or failed for as long as it is open:
 *   pending    Mollie has it, or we are about to call. Mollie accepts most refunds first and pays them out later, so an accepted
 *              refund stays pending until Mollie reports `refunded` (returned status, payment webhook, or Admin's reconcile).
 *   failed     visible to Admin, Gift stays locked. It never reactivates by itself: only retryRefund or releaseRefundLock moves it on.
 *   completed  money returned. A full refund makes the Gift REFUNDED; a partial one releases the lock (see resolveRefundAmount).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { mollieForMolliePaymentId } from './molliePaymentAccount.service.js';
import { GIFT_INSTANCE_STATUS, REFUND_ELIGIBLE_STATUSES } from '../constants/localgifts.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { REFUND_ATTEMPT_STATUS, REFUND_LOCK } from '../constants/voucher.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';
import { feeCentsOf } from './lg.saleJourney.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * Fetches everything both eligibility-checking and the refund itself
 * need, including the owning location's partner_id (the merchant path
 * uses this for its ownership check; the admin path ignores it).
 */
export async function getInstanceForRefund(instanceId) {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      id, status, type, price_paid_cents, refunded_amount_cents, balance_cents, buyer_profile_id, gift_id_public, location_id, refund_lock,
      location:locations(partner_id),
      payment:payments!gift_instances_payment_id_fkey(id, mollie_payment_id)
    `)
    .eq('id', instanceId)
    .maybeSingle();

  if (error) throw error;
  return instance;
}

/**
 * Pre-launch QA point 28 fix — real gap found: refund was full-amount-only,
 * with no way for Admin to issue a smaller, partial monetary refund (e.g. a
 * goodwill gesture for a support ticket) without voiding the whole gift.
 *
 * Deliberately a PURE MONEY adjustment, not a value/balance adjustment —
 * decided explicitly (not assumed) because a Value gift's price_paid_cents
 * can legitimately differ from its redeemable value_cents (sold at a
 * discount, see checkpoint 15's own finding), so there is no single correct
 * proportional formula to shrink the recipient's redeemable balance by a
 * partial money refund without a real business decision on rounding/scale.
 * A partial refund here returns money to the buyer and records it — the
 * gift stays exactly as redeemable as before. Only once the CUMULATIVE
 * refunded amount reaches the full price paid does the instance become
 * REFUNDED (terminal, blocking further redemption/refund) — the existing,
 * already-tested full-refund behavior is just the case where the first
 * refund happens to cover the whole price.
 *
 * @param {object} instance - from getInstanceForRefund (needs price_paid_cents, refunded_amount_cents, type)
 * @param {number|null|undefined} requestedAmountCents - omit/null for "refund whatever remains" (full, backward compatible)
 * @returns {number} the amount (in cents) to actually refund this call
 * @throws serviceError('invalid_amount', ...) on an out-of-range/malformed amount
 */
function resolveRefundAmount(instance, requestedAmountCents) {
  const alreadyRefunded = instance.refunded_amount_cents ?? 0;
  const remaining = instance.price_paid_cents - alreadyRefunded;

  if (requestedAmountCents === undefined || requestedAmountCents === null) {
    return remaining;
  }

  const amount = Number(requestedAmountCents);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw serviceError('invalid_amount', 'amount_cents must be a positive integer', 400);
  }
  if (amount > remaining) {
    throw serviceError('invalid_amount', `amount_cents cannot exceed the remaining refundable amount (${remaining})`, 400);
  }
  // Offer gifts have no balance/partial concept (single-use, binary
  // redeemed/not) — refunding anything less than the full remaining price
  // would leave a half-refunded, still-fully-redeemable Offer, which makes
  // no sense for a fixed one-time perk. Value gifts alone support partial.
  if (instance.type === 'offer' && amount < remaining) {
    throw serviceError('invalid_amount', 'Offer gifts can only be refunded in full', 400);
  }

  return amount;
}

/**
 * Spec §7.3 / rule 46. Two checks, both required:
 *   1. status is one of REFUND_ELIGIBLE_STATUSES (not partially/fully
 *      redeemed, not already refunded/cancelled/expired)
 *   2. NO successful redemption record exists for this instance — a
 *      defense-in-depth check against the status field alone (rule 46:
 *      "no redemption records"), since gift_redemptions can carry
 *      REJECTED attempt rows (wrong location, over balance, etc.) that
 *      must NOT block a refund — only a result='success' row means the
 *      gift was actually redeemed. In this codebase's current code,
 *      status and successful-redemption-existence are already always in
 *      lockstep (lg.scan.service.js:redeemGiftInstance only updates
 *      status on a successful redemption) — this second check is real
 *      verification the task asked for, not a check against a scenario
 *      that could currently diverge, but it's cheap and catches any
 *      future bug that breaks that invariant.
 *
 * `code` is for a merchant-facing message: the English `reason` is the service error Admin sees, not interface copy.
 *
 * @returns {Promise<{ eligible: true }|{ eligible: false, reason: string, code: string }>}
 */
export async function checkRefundEligibility(instance) {
  if (!instance) return { eligible: false, reason: 'Gift instance not found', code: 'not_found' };

  if (instance.refund_lock) {
    return { eligible: false, reason: 'A refund for this Gift is already pending or failed. Resolve that one first.', code: 'refund_open' };
  }

  if (!REFUND_ELIGIBLE_STATUSES.includes(instance.status)) {
    return { eligible: false, reason: `Cannot refund a gift with status "${instance.status}"`, code: instance.status };
  }

  const { count, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('id', { count: 'exact', head: true })
    .eq('gift_instance_id', instance.id)
    .eq('result', 'success');
  if (error) throw error;
  if ((count ?? 0) > 0) {
    return { eligible: false, reason: 'This gift has already been redeemed', code: 'redeemed' };
  }

  if (!instance.payment?.mollie_payment_id) {
    return { eligible: false, reason: 'This instance has no linked payment to refund', code: 'no_payment' };
  }

  return { eligible: true };
}

const STALE_ATTEMPT_MS = 5 * 60 * 1000;
/** Postgres / PostgREST codes for a column that does not exist (a migration not applied yet). */
const MISSING_COLUMN = ['42703', 'PGRST204'];
const RETURN_FIELDS = 'id, status, balance_cents, refunded_amount_cents, refunded_at, refund_lock';

async function getOpenAttempt(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_refund_attempts')
    .select('*')
    .eq('gift_instance_id', instanceId)
    .in('status', [REFUND_ATTEMPT_STATUS.PENDING, REFUND_ATTEMPT_STATUS.FAILED])
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function currentInstanceState(instanceId) {
  const { data, error } = await supabaseAdmin.from('gift_instances').select(RETURN_FIELDS).eq('id', instanceId).single();
  if (error) throw error;
  return data;
}

async function logRefundAudit(instance, action, attempt, { partnerId, actorId, actorType, reason, metadata } = {}) {
  const resolvedPartnerId = partnerId ?? instance.location?.partner_id ?? null;
  if (!resolvedPartnerId) {
    console.error('[lg.refund] No partnerId available to attribute audit_events row — instance has no location.partner_id and none was passed:', { instanceId: instance.id });
    return;
  }
  await logAuditEvent({
    partnerId: resolvedPartnerId,
    entityType: ENTITY_TYPE.GIFT_INSTANCE,
    entityId: instance.id,
    action,
    actorId: actorId ?? attempt.actor_id ?? null,
    actorType: actorType ?? attempt.actor_type ?? ACTOR_TYPE.SYSTEM,
    reason: reason ?? attempt.reason ?? null,
    metadata: { refund_attempt_id: attempt.id, amount_cents: attempt.amount_cents, gift_id_public: instance.gift_id_public, ...metadata },
  });
}

/** Only the winner of the conditional update on refund_lock gets past this, so a webhook, a reconcile and the original call finalize once. */
async function completeRefund(instance, attempt) {
  const refundedBefore = instance.refunded_amount_cents ?? 0;
  // Refund & Resend spec (26 Nov 2026): amount_cents is what Mollie returns, which can include the Gift service fee. Only the Gift value
  // counts toward refunded_amount_cents: that is the business's money, and the payout must not be charged for LocalGifts' fee.
  // Client answer 8 (30 Nov 2026): the video fee and the payment costs can be returned too (migration 247 records them); none of them is Gift value.
  const feePart = feeCentsOf(attempt);
  const giftPart = Math.min(attempt.amount_cents - feePart, Math.max(0, instance.price_paid_cents - refundedBefore));
  const newRefundedTotal = refundedBefore + Math.max(0, giftPart);
  const isFullyRefunded = newRefundedTotal >= instance.price_paid_cents;
  const now = new Date().toISOString();

  // Status/balance are only touched once the CUMULATIVE refunded amount
  // reaches the full price paid — a partial refund is a pure money
  // adjustment, the gift stays exactly as redeemable as before (see
  // resolveRefundAmount's doc comment for the reasoning). Client follow-up
  // (pre-launch checklist item 6, "Refund handling") — a FULL refund must
  // also zero `balance_cents`, not just flip `status`: REFUNDED is already
  // a terminal status that blocks redemption on its own, but leaving the
  // stale pre-refund balance sitting on the row meant any UI reading
  // balance_cents directly (found live: the business redeem "Check" screen,
  // local-gifts/src/app/business/redeem/verified/page.js, shows a
  // "Remaining balance" line sourced straight from this field for a
  // terminal instance) still displayed real redeemable-looking money on a
  // gift that's actually been fully refunded. Zeroing it here fixes that at
  // the source for every reader, not just that one screen.
  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('gift_instances')
    .update({
      ...(isFullyRefunded ? { status: GIFT_INSTANCE_STATUS.REFUNDED, balance_cents: 0 } : {}),
      refunded_amount_cents: newRefundedTotal,
      refunded_at: now,
      refund_lock: null,
      refund_locked_at: null,
    })
    .eq('id', instance.id)
    .not('refund_lock', 'is', null)
    .select(RETURN_FIELDS)
    .maybeSingle();
  if (updateErr) throw updateErr;

  const { error: attemptErr } = await supabaseAdmin
    .from('gift_refund_attempts')
    .update({ status: REFUND_ATTEMPT_STATUS.COMPLETED, resolved_at: now, error_message: null })
    .eq('id', attempt.id)
    .in('status', [REFUND_ATTEMPT_STATUS.PENDING, REFUND_ATTEMPT_STATUS.FAILED]);
  if (attemptErr) throw attemptErr;

  if (!updated) return currentInstanceState(instance.id); // someone else finalized it

  if (isFullyRefunded) {
    await supabaseAdmin
      .from('payments')
      .update({ status: 'refunded', processed_at: now })
      .eq('id', instance.payment.id);
  }

  if (instance.buyer_profile_id) {
    createActivity({
      customerId: instance.buyer_profile_id,
      type: ACTIVITY_TYPE.LG_GIFT_REFUNDED,
      title: isFullyRefunded ? 'Gift refunded' : 'Partial refund issued',
      description: isFullyRefunded
        ? 'Your Localgift purchase has been refunded.'
        : `You received a partial refund of €${(attempt.amount_cents / 100).toFixed(2)} for your Localgift purchase.`,
      metadata: { gift_id_public: instance.gift_id_public, amount_cents: attempt.amount_cents },
    }).catch((err) => console.error('[lg.refund] refund activity error (silent):', err.message));
  }

  await logRefundAudit(instance, AUDIT_ACTION.REFUND_ISSUED, attempt, {
    metadata: {
      refunded_amount_total_cents: newRefundedTotal,
      is_full_refund: isFullyRefunded,
      service_fee_refunded_cents: attempt.service_fee_cents ?? 0,
      retained_service_fee_cents: attempt.retained_service_fee_cents ?? null,
      video_fee_refunded_cents: attempt.video_fee_cents ?? 0,
      retained_video_fee_cents: attempt.retained_video_fee_cents ?? null,
      payment_fee_refunded_cents: attempt.payment_fee_cents ?? 0,
      mollie_refund_id: attempt.mollie_refund_id ?? null,
    },
  });

  return updated;
}

async function failRefund(instance, attempt, message) {
  const { error: lockErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ refund_lock: REFUND_LOCK.FAILED })
    .eq('id', instance.id)
    .not('refund_lock', 'is', null);
  if (lockErr) throw lockErr;

  const { error: attemptErr } = await supabaseAdmin
    .from('gift_refund_attempts')
    .update({ status: REFUND_ATTEMPT_STATUS.FAILED, error_message: message?.slice(0, 500) ?? null })
    .eq('id', attempt.id);
  if (attemptErr) throw attemptErr;

  captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'LG refund failed; the Gift stays locked until Admin resolves it', {
    giftInstanceId: instance.id, refundAttemptId: attempt.id, error: message,
  });
  await logRefundAudit(instance, AUDIT_ACTION.REFUND_FAILED, attempt, { metadata: { error: message?.slice(0, 500) ?? null } });
}

/** Maps a Mollie refund onto the attempt: final answers settle it, anything else stays pending. */
async function applyMollieRefund(instance, attempt, refund) {
  if (refund.id && refund.id !== attempt.mollie_refund_id) {
    const { error } = await supabaseAdmin.from('gift_refund_attempts').update({ mollie_refund_id: refund.id }).eq('id', attempt.id);
    if (error) throw error;
  }
  if (refund.status === 'refunded') return completeRefund(instance, attempt);
  if (refund.status === 'failed' || refund.status === 'canceled') {
    await failRefund(instance, attempt, `Mollie reported this refund as ${refund.status}`);
    return currentInstanceState(instance.id);
  }
  return currentInstanceState(instance.id);
}

/**
 * A retry after an unclear failure (a timeout can hide a refund Mollie did accept) first looks for that refund by our attempt id, so
 * money is never returned twice. The idempotency key covers the same case for Mollie's own window.
 */
async function findMollieRefundForAttempt(paymentId, attemptId) {
  const mollie = await mollieForMolliePaymentId(paymentId);
  const page = await mollie.client.paymentRefunds.page({ paymentId, limit: 250, ...mollie.params });
  return [...page].find((r) => r.metadata?.refundAttemptId === attemptId) ?? null;
}

/**
 * Refund & Resend spec (26 Nov 2026): "never treat timeout as failure". Only an answer from Mollie that refuses the request (4xx, not a
 * timeout or rate limit) is a confirmed failure. Anything else leaves the refund pending: the Gift stays blocked, and the webhook, the
 * reconcile sweep or Admin finds out what Mollie really did (a refund it did take is found back by our attempt id).
 */
export function isConfirmedMollieRejection(err) {
  const code = Number(err?.statusCode);
  return Number.isInteger(code) && code >= 400 && code < 500 && code !== 408 && code !== 429;
}

async function submitToMollie(instance, attempt, idempotencyKey) {
  let refund;
  try {
    // Mollie Connect: a payment on the business's own account is refunded there (the application fee stays with LocalGifts, which
    // matches the rule that a refund keeps the Gift service fee).
    const mollie = await mollieForMolliePaymentId(instance.payment.mollie_payment_id);
    refund = await mollie.client.paymentRefunds.create({
      ...mollie.params,
      paymentId: instance.payment.mollie_payment_id,
      amount: { currency: 'EUR', value: (attempt.amount_cents / 100).toFixed(2) },
      metadata: { refundAttemptId: attempt.id },
      idempotencyKey,
    });
  } catch (mollieErr) {
    console.error('[lg.refund] Mollie refund failed:', mollieErr);
    if (!isConfirmedMollieRejection(mollieErr)) {
      const { error } = await supabaseAdmin.from('gift_refund_attempts').update({ error_message: mollieErr.message?.slice(0, 500) ?? null }).eq('id', attempt.id);
      if (error) console.error('[lg.refund] could not note the unclear Mollie answer:', error.message);
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'LG refund: Mollie answer unclear; the refund stays pending until reconciled', {
        giftInstanceId: instance.id, refundAttemptId: attempt.id, error: mollieErr.message,
      });
      return currentInstanceState(instance.id);
    }
    await failRefund(instance, attempt, mollieErr.message);
    throw serviceError('payment_provider_error', 'Refund could not be processed. The Gift stays locked until this is resolved.', 500);
  }
  return applyMollieRefund(instance, attempt, refund);
}

/**
 * Starts a refund (spec rules 44/47/48/49 — the idempotency guarantee of
 * rule 43/50 is the CALLER's responsibility, via
 * middleware/requireIdempotencyKey.js wrapping the route). Re-reads and
 * re-validates instance state rather than trusting a caller-supplied
 * object, then locks: the lock's own WHERE repeats the status and balance
 * it validated, so a redemption that landed in between makes it match
 * nothing, and the redeem UPDATE (lg.scan.service.js) refuses a locked row.
 *
 * @param {string} instanceId
 * @param {object} opts
 * @param {string|null} opts.actorId - profiles.id (business user) or admin_users.id
 * @param {string} opts.actorType - one of constants/auditEvents.js:ACTOR_TYPE
 * @param {string|null} [opts.partnerId] - for the audit trail; resolved from the instance's own location if omitted
 * @param {string|null} [opts.reason] - human-entered reason (mandatory for the merchant path, optional for admin)
 * @param {number|null} [opts.amountCents] - pre-launch QA point 28 — omit for a full refund (backward compatible default); pass a smaller positive integer for a partial monetary refund (see resolveRefundAmount's own doc comment for why this never touches redeemable balance)
 * @returns {Promise<{ id: string, status: string, balance_cents: number|null, refunded_amount_cents: number|null, refunded_at: string|null, refund_lock: string|null }>}
 */
export async function executeRefund(instanceId, {
  actorId, actorType, partnerId, reason, amountCents,
  serviceFeeRefundCents = 0, retainedServiceFeeCents = null, videoFeeRefundCents = 0, retainedVideoFeeCents = null, paymentFeeRefundCents = 0,
}) {
  const instance = await getInstanceForRefund(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);

  const eligibility = await checkRefundEligibility(instance);
  if (!eligibility.eligible) {
    throw serviceError('invalid_transition', eligibility.reason, 409);
  }

  const refundAmount = resolveRefundAmount(instance, amountCents);
  const cents = (v) => Math.max(0, Number(v) || 0);
  const serviceFee = cents(serviceFeeRefundCents);
  const videoFee = cents(videoFeeRefundCents);
  const paymentFee = cents(paymentFeeRefundCents);

  // The partial unique index allows one open attempt per Gift, which settles two refunds started at once.
  const base = { gift_instance_id: instanceId, amount_cents: refundAmount + serviceFee + videoFee + paymentFee, status: REFUND_ATTEMPT_STATUS.PENDING, actor_id: actorId ?? null, actor_type: actorType ?? null, reason: reason ?? null };
  const serviceColumns = { service_fee_cents: serviceFee, retained_service_fee_cents: retainedServiceFeeCents };
  const videoColumns = { video_fee_cents: videoFee, retained_video_fee_cents: retainedVideoFeeCents, payment_fee_cents: paymentFee };
  const insertAttempt = (row) => supabaseAdmin.from('gift_refund_attempts').insert(row).select('*').single();
  let { data: attempt, error: attemptErr } = await insertAttempt({ ...base, ...serviceColumns, ...videoColumns });
  if (attemptErr && MISSING_COLUMN.includes(attemptErr.code)) {
    // Migration 247 not applied yet: the video fee and payment costs are recorded in service_fee_cents (migration 246), which is the
    // "not Gift value" part completeRefund keeps out of the business's refunded amount. The total and the business's money stay right.
    ({ data: attempt, error: attemptErr } = await insertAttempt({ ...base, service_fee_cents: serviceFee + videoFee + paymentFee, retained_service_fee_cents: retainedServiceFeeCents }));
  }
  if (attemptErr && MISSING_COLUMN.includes(attemptErr.code)) {
    // Migration 246 not applied either: a refund that returns any fee needs its column, a Gift-value-only refund does not.
    if (serviceFee + videoFee + paymentFee > 0) throw serviceError('refund_unavailable', 'Refunds that include fees need migration 246.', 503);
    ({ data: attempt, error: attemptErr } = await insertAttempt(base));
  }
  if (attemptErr) {
    if (attemptErr.code === '23505') throw serviceError('invalid_transition', 'A refund for this Gift is already pending or failed. Resolve that one first.', 409);
    throw attemptErr;
  }

  let lockQuery = supabaseAdmin
    .from('gift_instances')
    .update({ refund_lock: REFUND_LOCK.PENDING, refund_locked_at: new Date().toISOString() })
    .eq('id', instanceId)
    .eq('status', instance.status)
    .is('refund_lock', null);
  lockQuery = instance.balance_cents === null || instance.balance_cents === undefined
    ? lockQuery.is('balance_cents', null)
    : lockQuery.eq('balance_cents', instance.balance_cents);
  const { data: locked, error: lockErr } = await lockQuery.select('id').maybeSingle();
  if (lockErr || !locked) {
    await supabaseAdmin
      .from('gift_refund_attempts')
      .update({ status: REFUND_ATTEMPT_STATUS.RELEASED, resolved_at: new Date().toISOString(), resolution_reason: 'Gift changed before the lock could be taken' })
      .eq('id', attempt.id);
    if (lockErr) throw lockErr;
    throw serviceError('invalid_transition', 'This Gift changed while the refund was starting. Check it and try again.', 409);
  }

  await logRefundAudit(instance, AUDIT_ACTION.REFUND_LOCKED, attempt, { partnerId, actorId, actorType, reason });

  return submitToMollie({ ...instance, refund_lock: REFUND_LOCK.PENDING }, attempt, `lg-refund-${attempt.id}`);
}

/** Admin: try a failed refund again. The Gift stays locked throughout. */
export async function retryRefund(instanceId, { actorId } = {}) {
  const instance = await getInstanceForRefund(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);
  if (instance.refund_lock !== REFUND_LOCK.FAILED) throw serviceError('invalid_transition', 'Only a failed refund can be retried.', 409);
  const attempt = await getOpenAttempt(instanceId);
  if (!attempt) throw serviceError('invalid_transition', 'This Gift has no open refund to retry.', 409);

  const { data: claimed, error: claimErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ refund_lock: REFUND_LOCK.PENDING })
    .eq('id', instanceId)
    .eq('refund_lock', REFUND_LOCK.FAILED)
    .select('id')
    .maybeSingle();
  if (claimErr) throw claimErr;
  if (!claimed) throw serviceError('invalid_transition', 'This refund is already being retried.', 409);

  const { error: attemptErr } = await supabaseAdmin
    .from('gift_refund_attempts')
    .update({ status: REFUND_ATTEMPT_STATUS.PENDING, error_message: null })
    .eq('id', attempt.id);
  if (attemptErr) throw attemptErr;

  const live = { ...instance, refund_lock: REFUND_LOCK.PENDING };
  const open = { ...attempt, status: REFUND_ATTEMPT_STATUS.PENDING };
  const paymentId = instance.payment.mollie_payment_id;

  // With a Mollie id the earlier refund is known to have failed there: a new key makes a really new one. Without an id it is unclear
  // whether Mollie ever took it, so look it up first and reuse the same key.
  if (!attempt.mollie_refund_id) {
    let existing;
    try {
      existing = await findMollieRefundForAttempt(paymentId, attempt.id);
    } catch (mollieErr) {
      await failRefund(live, open, mollieErr.message);
      throw serviceError('payment_provider_error', 'Mollie could not be reached. The Gift stays locked.', 500);
    }
    if (existing && !['failed', 'canceled'].includes(existing.status)) return applyMollieRefund(live, open, existing);
  }
  const key = attempt.mollie_refund_id ? `lg-refund-${attempt.id}-${Date.now()}` : `lg-refund-${attempt.id}`;
  await logRefundAudit(instance, AUDIT_ACTION.REFUND_LOCKED, attempt, { actorId, actorType: ACTOR_TYPE.ADMIN, metadata: { retry: true } });
  return submitToMollie(live, open, key);
}

/**
 * Asks Mollie where an open refund stands. Used by the payment webhook, which Mollie calls when a refund changes, and by Admin's
 * reconcile action. A pending attempt that never got a Mollie id has nothing to ask about here.
 */
export async function reconcileRefund(instanceId) {
  const instance = await getInstanceForRefund(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);
  const attempt = await getOpenAttempt(instanceId);
  if (!attempt) return currentInstanceState(instanceId);
  // Open attempt, no lock: the process stopped either after finalizing the Gift (Mollie id known) or before taking the lock (nothing happened).
  if (!instance.refund_lock) {
    if (attempt.mollie_refund_id) return completeRefund(instance, attempt);
    await supabaseAdmin
      .from('gift_refund_attempts')
      .update({ status: REFUND_ATTEMPT_STATUS.RELEASED, resolved_at: new Date().toISOString(), resolution_reason: 'Stopped before the Gift was locked; nothing was sent to Mollie' })
      .eq('id', attempt.id);
    return currentInstanceState(instanceId);
  }

  const paymentId = instance.payment.mollie_payment_id;
  const refund = attempt.mollie_refund_id
    ? await mollieForMolliePaymentId(paymentId).then((m) => m.client.paymentRefunds.get(attempt.mollie_refund_id, { paymentId, ...m.params }))
    : await findMollieRefundForAttempt(paymentId, attempt.id);
  if (!refund) {
    // The call to Mollie never landed and the process died with it. The age check leaves a call that is still in flight alone.
    const stale = attempt.status === REFUND_ATTEMPT_STATUS.PENDING && Date.now() - new Date(attempt.created_at).getTime() > STALE_ATTEMPT_MS;
    if (stale) await failRefund(instance, attempt, 'Mollie has no record of this refund');
    return currentInstanceState(instanceId);
  }
  if (attempt.status === REFUND_ATTEMPT_STATUS.FAILED && refund.status !== 'refunded') return currentInstanceState(instanceId);
  return applyMollieRefund(instance, attempt, refund);
}

/** Webhook entry: a refund's progress arrives as a call for its payment, whose own status stays `paid`. */
export async function reconcileRefundForMolliePayment(molliePaymentId) {
  const { data: payment, error } = await supabaseAdmin
    .from('payments')
    .select('gift_instance_id')
    .eq('mollie_payment_id', molliePaymentId)
    .maybeSingle();
  if (error) throw error;
  if (!payment?.gift_instance_id) return;
  const { data: instance, error: instanceErr } = await supabaseAdmin
    .from('gift_instances')
    .select('id, refund_lock')
    .eq('id', payment.gift_instance_id)
    .maybeSingle();
  if (instanceErr) throw instanceErr;
  // A chargeback hold is not a refund; services/lg.chargeback.service.js owns it.
  if (instance?.refund_lock && instance.refund_lock !== REFUND_LOCK.CHARGEBACK) await reconcileRefund(instance.id);
}

/**
 * Admin: give up on a failed refund and let the Gift be used again. The one way a failed refund reactivates, always with a person and a
 * reason on record. A pending refund cannot be released: Mollie may still pay it out.
 */
export async function releaseRefundLock(instanceId, { actorId, reason }) {
  if (!reason?.trim()) throw serviceError('reason_required', 'A reason is required to release a refund lock.', 400);
  const instance = await getInstanceForRefund(instanceId);
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);
  if (instance.refund_lock !== REFUND_LOCK.FAILED) throw serviceError('invalid_transition', 'Only a failed refund can be released.', 409);
  const attempt = await getOpenAttempt(instanceId);

  const { data: released, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ refund_lock: null, refund_locked_at: null })
    .eq('id', instanceId)
    .eq('refund_lock', REFUND_LOCK.FAILED)
    .select(RETURN_FIELDS)
    .maybeSingle();
  if (error) throw error;
  if (!released) throw serviceError('invalid_transition', 'This refund changed. Check it and try again.', 409);

  if (attempt) {
    const { error: attemptErr } = await supabaseAdmin
      .from('gift_refund_attempts')
      .update({ status: REFUND_ATTEMPT_STATUS.RELEASED, resolved_by: actorId ?? null, resolution_reason: reason.trim(), resolved_at: new Date().toISOString() })
      .eq('id', attempt.id);
    if (attemptErr) throw attemptErr;
  }

  await logRefundAudit(instance, AUDIT_ACTION.REFUND_LOCK_RELEASED, attempt ?? { id: null, amount_cents: null }, { actorId, actorType: ACTOR_TYPE.ADMIN, reason: reason.trim() });
  return released;
}

/**
 * Refund & Resend spec: an unknown or delayed Mollie status keeps the Gift blocked and is reconciled. Called when Sale Detail is opened
 * for a refund that has been pending for a while. Never throws: the page still opens when Mollie cannot be reached.
 * @returns {Promise<boolean>} true when a reconcile ran (the caller reads again)
 */
export async function reconcileIfStale(instance, refundAttempts = [], now = Date.now()) {
  if (instance?.refund_lock !== REFUND_LOCK.PENDING) return false;
  const open = refundAttempts.find((a) => a.status === REFUND_ATTEMPT_STATUS.PENDING);
  if (!open || now - new Date(open.created_at).getTime() < STALE_ATTEMPT_MS) return false;
  try {
    await reconcileRefund(instance.id);
  } catch (err) {
    console.error('[lg.refund] reconcile on read failed (the refund stays pending):', err.message);
  }
  return true;
}

/** Sweep for refunds still pending after a few minutes (runs with the five-minute scheduled-delivery trigger). */
export async function reconcileStaleRefunds({ limit = 50 } = {}) {
  const cutoff = new Date(Date.now() - STALE_ATTEMPT_MS).toISOString();
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id')
    .eq('refund_lock', REFUND_LOCK.PENDING)
    .lte('refund_locked_at', cutoff)
    .limit(limit);
  if (error) throw error;
  let reconciled = 0;
  for (const { id } of data ?? []) {
    try {
      await reconcileRefund(id);
      reconciled += 1;
    } catch (err) {
      console.error('[lg.refund] reconcile sweep failed for', id, err.message);
    }
  }
  return { checked: data?.length ?? 0, reconciled };
}
