/**
 * services/lg.subscription.webhook.service.js
 *
 * Webhook-only data-layer mutations for LocalGifts subscriptions (Phase 2,
 * TASK 3) — activating a subscription once the first Mollie payment
 * clears, recording every recurring invoice (success or failure), and
 * extending/pausing the billing period. Kept separate from
 * services/lg.subscription.service.js (the business-facing read/select-
 * plan/cancel layer) and from services/lg.webhook.service.js (gift
 * webhooks) — three narrow files over one growing one, matching this
 * codebase's existing lg.*.service.js convention.
 *
 * Deliberately has ZERO imports from services/webhook.service.js or any
 * other LC-shaped file — see BACKEND/LG_BACKEND_ASSESSMENT.md for why that
 * matters (Task 1B fixed exactly this kind of coupling for gift webhooks;
 * this file is written to never need the same fix).
 */

import { addMonths } from 'date-fns';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { LG_SUBSCRIPTION_STATUS, LG_INVOICE_STATUS } from '../constants/lgSubscriptions.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { notifyOnboardingEvent } from './onboardingNotifications.service.js';

/**
 * 12 months from a given moment — the annual billing period LG subscriptions
 * use (constants/lgSubscriptions.js:LG_SUBSCRIPTION_INTERVAL).
 */
export function computePeriodEnd(fromDate) {
  return addMonths(fromDate, 12);
}

/**
 * Activates a subscription on the first payment's 'paid' webhook —
 * upserts on partner_id so a business resubscribing after a prior
 * cancellation/expiry reuses the same row (see 121_lg_subscriptions.sql's
 * UNIQUE(partner_id)) rather than erroring on conflict.
 *
 * @param {object} opts
 * @param {string} opts.partnerId
 * @param {string} opts.planType
 * @param {number} opts.priceCents
 * @param {string} opts.mollieCustomerId
 * @returns {Promise<object>} the new/updated lg_subscriptions row
 */
export async function activateSubscription({ partnerId, planType, priceCents, mollieCustomerId, offer = null }) {
  const now = new Date();

  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — real
  // idempotency fix. The pre-rework version of this function did a plain
  // read-then-write: read onboarding_status, decide completingOnboarding,
  // then write 'live' unconditionally — a duplicate/retried webhook
  // delivery for the same payment could read the SAME 'approved_awaiting_
  // payment' value twice (before the first call's write lands) and run the
  // onboarding-completion block twice. This is now a single atomic
  // conditional UPDATE — `WHERE onboarding_status = 'approved_awaiting_
  // payment'` — checked by ROWS AFFECTED (`.select()` returning a row),
  // not a separate read+write. Postgres serializes concurrent UPDATEs to
  // the same row, so at most one of two racing calls can ever see itself as
  // the one that flipped the status; the second sees zero rows affected and
  // treats it as "not completing onboarding," same as an ordinary
  // already-`live` merchant renewing.
  const { data: onboardingRows, error: onboardingUpdateErr } = await supabaseAdmin
    .from('partners')
    .update({ onboarding_status: 'paid_awaiting_activation' })
    .eq('id', partnerId)
    .eq('onboarding_status', 'approved_awaiting_payment')
    .select('id, onboarding_gift_id');
  if (onboardingUpdateErr) throw onboardingUpdateErr;
  const completingOnboarding = (onboardingRows?.length ?? 0) > 0;
  const onboardingGiftId = onboardingRows?.[0]?.onboarding_gift_id ?? null;

  const { data, error } = await supabaseAdmin
    .from('lg_subscriptions')
    .upsert(
      {
        partner_id: partnerId,
        plan_type: planType,
        status: LG_SUBSCRIPTION_STATUS.ACTIVE,
        price_cents: priceCents,
        mollie_customer_id: mollieCustomerId,
        // A new paid subscription gets its own Mollie renewal (a rejoining business's old one was cancelled).
        mollie_subscription_id: null,
        billing_start_date: now.toISOString(),
        current_period_end: computePeriodEnd(now).toISOString(),
        cancel_at_period_end: false,
        cancelled_at: null,
        updated_at: now.toISOString(),
        // Selected Partners: the paid offer is locked here; renewals charge price_cents (this offer's total) again. A
        // Standard payment or a rejoin clears it, so a lapsed business never keeps an old benefit.
        offer_id: offer?.id ?? null,
        free_months: offer?.free_months ?? null,
        annual_fee_cents: offer?.annual_fee_cents ?? null,
        vat_cents: offer?.vat_cents ?? null,
        currency: offer?.currency ?? 'EUR',
      },
      { onConflict: 'partner_id' }
    )
    .select()
    .single();

  if (error) throw error;

  // Webhook-triggered (a Mollie payment cleared) — no human actor in this
  // request at all, hence actor_type SYSTEM / actor_id null. This is the
  // "genuinely system-initiated" case constants/auditEvents.js's
  // ACTOR_TYPE.SYSTEM doc comment describes.
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.SUBSCRIPTION,
    entityId: data.id,
    action: AUDIT_ACTION.SUBSCRIPTION_STARTED,
    actorId: null,
    actorType: ACTOR_TYPE.SYSTEM,
    metadata: { plan_type: planType, price_cents: priceCents, offer_id: offer?.id ?? null, free_months: offer?.free_months ?? null },
  });

  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — this used to be
  // the actual "go live" transition (auto-publish the onboarding Gift, flip
  // locations.active, grant business_capabilities.gifts, set
  // onboarding_status='live'), all inline here, non-transactionally. That
  // entire block now lives SOLELY in services/admin.partners.service.js:
  // confirmGoLive, gated behind a real manual admin action and a real DB
  // transaction/RPC (migration 142:confirm_partner_go_live) — not
  // duplicated here. This function's only remaining onboarding-specific
  // responsibility is the atomic status flip to 'paid_awaiting_activation'
  // performed above (before the lg_subscriptions upsert), so a partner
  // reaching this point simply moves one step closer to LIVE rather than
  // going live outright.
  if (completingOnboarding) {
    console.log(`[lg.subscription.webhook] Payment cleared — partner=${partnerId} is now paid_awaiting_activation (gift_id=${onboardingGiftId}); awaiting admin Confirm Go Live`);

    // Track 03, TASK 2 — notification 4/6. Only the approved review's own
    // revision is meaningful here for the dedup key (a duplicate webhook
    // delivery for the SAME payment must not re-notify — see this
    // function's own idempotency fix above; this read is cheap and
    // separate from that guard, purely for the notification's dedupKey).
    const { data: approvedReview } = await supabaseAdmin
      .from('partner_onboarding_reviews')
      .select('revision')
      .eq('partner_id', partnerId)
      .eq('status', 'approved')
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle();
    await notifyOnboardingEvent(partnerId, 'paid', { revision: approvedReview?.revision });
  }

  // completing_onboarding: the business is now paid_awaiting_activation; its year (and its Mollie renewal) start at Go Live.
  return { ...data, completing_onboarding: completingOnboarding };
}

/**
 * Links the Mollie recurring Subscription object to our row, once created
 * (mirrors webhook.service.js:createSubscriptionForPass updating
 * passes.mollie_subscription_id after the fact).
 */
export async function setMollieSubscriptionId(subscriptionId, mollieSubscriptionId) {
  const { error } = await supabaseAdmin
    .from('lg_subscriptions')
    .update({ mollie_subscription_id: mollieSubscriptionId, updated_at: new Date().toISOString() })
    .eq('id', subscriptionId);

  if (error) throw error;
}

/**
 * Client doc "LG - Review" point 5 — keeps the FIRST-payment attempt row
 * (`lg_subscription_attempts`, created by `startPlanSelection` before
 * redirect) in sync with every real webhook outcome, paid or not. This is
 * the one place that finally gives a failed/expired/cancelled first
 * subscription attempt a real, polled status — see that table's own
 * migration for the full gap this closes. Never throws (same "a
 * notification-shaped side effect must not fail the real webhook
 * processing" posture this file's other non-critical writes already
 * follow) — the attempt row is a UI convenience, not the source of truth
 * for whether the business is actually subscribed.
 */
export async function updateSubscriptionAttemptStatus(molliePaymentId, status) {
  try {
    const { error } = await supabaseAdmin
      .from('lg_subscription_attempts')
      .update({ status })
      .eq('mollie_payment_id', molliePaymentId);
    if (error) throw error;
  } catch (err) {
    console.error('[lg.subscription.webhook] updateSubscriptionAttemptStatus error (non-fatal):', err.message);
  }
}

/**
 * Fetches a subscription by its own id — used when a recurring Mollie
 * charge's metadata carries subscriptionId (copied by Mollie from the
 * Subscription object's own metadata onto every generated payment, same
 * pattern webhook.service.js:getPassForRecurringPayment relies on for
 * passId).
 */
export async function getSubscriptionById(subscriptionId) {
  const { data, error } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('*')
    .eq('id', subscriptionId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function findInvoiceForPayment(molliePaymentId) {
  const { data, error } = await supabaseAdmin
    .from('lg_billing_invoices')
    .select('id, status')
    .eq('mollie_payment_id', molliePaymentId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * A row for this payment already exists. The same status is a repeat delivery. A different status is a real event (the webhook lock is per
 * payment and status, so a payment moving from failed to paid reaches here once), and the row follows it. Conditional on the status read, so
 * of two racing deliveries only one reports it.
 */
async function applyToExistingInvoice(existing, { status, paid }) {
  if (existing.status === status) return { recorded: false };
  const { data, error } = await supabaseAdmin
    .from('lg_billing_invoices')
    .update({ status, paid_at: paid ? new Date().toISOString() : null })
    .eq('id', existing.id)
    .eq('status', existing.status)
    .select('id');
  if (error) throw error;
  return { recorded: (data?.length ?? 0) > 0 };
}

/**
 * Records one billing event: the first payment or any recurring charge, success or failure. One row per Mollie payment (migration 209),
 * matching the `payments` table's "one row per invoicing event" philosophy without reusing that table (see 121_lg_subscriptions.sql for why
 * lg_billing_invoices stays separate).
 *
 * Idempotent per payment. Deliberately a plain insert and not an upsert: `onConflict` cannot target a partial unique index, and this way the
 * code is also correct before migration 209 is applied. The check before the insert covers a repeat delivery; the unique violation covers
 * two deliveries racing past that check.
 *
 * @returns {Promise<{ recorded: boolean }>} false when this delivery changed nothing. Callers use it to skip what must happen once per
 *   event: extending the period, marking past due, creating the Mollie subscription.
 */
export async function recordInvoice({ subscriptionId, partnerId, amountCents, status, molliePaymentId, paid }) {
  if (molliePaymentId) {
    const existing = await findInvoiceForPayment(molliePaymentId);
    if (existing) return applyToExistingInvoice(existing, { status, paid });
  }

  const { error } = await supabaseAdmin.from('lg_billing_invoices').insert({
    subscription_id: subscriptionId,
    partner_id: partnerId,
    amount_cents: amountCents,
    status,
    mollie_payment_id: molliePaymentId ?? null,
    paid_at: paid ? new Date().toISOString() : null,
  });

  if (!error) return { recorded: true };
  if (error.code !== '23505' || !molliePaymentId) throw error;

  const winner = await findInvoiceForPayment(molliePaymentId);
  if (!winner) throw error;
  return applyToExistingInvoice(winner, { status, paid });
}

/**
 * A recurring charge succeeded — extend the period from its OLD end date
 * (not from "now"), same drift-avoidance reasoning as
 * webhook.service.js:extendPassExpiration, and clear past_due if the
 * subscription had fallen behind and just recovered.
 */
export async function extendSubscriptionPeriod(subscriptionId, currentPeriodEnd) {
  const newPeriodEnd = computePeriodEnd(new Date(currentPeriodEnd));

  const { error } = await supabaseAdmin
    .from('lg_subscriptions')
    .update({
      current_period_end: newPeriodEnd.toISOString(),
      status: LG_SUBSCRIPTION_STATUS.ACTIVE,
      updated_at: new Date().toISOString(),
    })
    .eq('id', subscriptionId);

  if (error) throw error;
}

/**
 * A recurring charge failed/was canceled/expired — mark past_due, but
 * take NO other action. Mollie retries recurring charges automatically on
 * its own schedule; we don't cancel the Mollie subscription or touch
 * current_period_end here (contrast with
 * webhook.service.js:invalidateRecurringPass, which invalidates the pass
 * and cancels the subscription on the very first failure — LG deliberately
 * does not mirror that, see constants/lgSubscriptions.js for the reasoning).
 */
export async function markPastDue(subscriptionId, partnerId) {
  const { error } = await supabaseAdmin
    .from('lg_subscriptions')
    .update({ status: LG_SUBSCRIPTION_STATUS.PAST_DUE, updated_at: new Date().toISOString() })
    .eq('id', subscriptionId);

  if (error) throw error;

  // Webhook-triggered (a recurring Mollie charge failed) — no human actor.
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.SUBSCRIPTION,
    entityId: subscriptionId,
    action: AUDIT_ACTION.SUBSCRIPTION_PAST_DUE,
    actorId: null,
    actorType: ACTOR_TYPE.SYSTEM,
    metadata: {},
  });
}
