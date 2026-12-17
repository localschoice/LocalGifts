/**
 * services/lg.subscription.service.js
 *
 * Business-facing data layer for LocalGifts subscriptions (Phase 2, TASK 3)
 * — plan selection (first Mollie payment), cancellation, status/invoice
 * reads. Webhook-triggered mutations (activating a subscription once the
 * first payment clears, recording recurring invoices, extending the
 * billing period) live in services/lg.subscription.webhook.service.js —
 * same file-per-concern split Task 1B established for gift webhooks.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { onPlatformAccounts, platformClient, subscriptionAccount, webhookUrlFor } from '../lib/mollieAccounts.js';
import { getPlanGrossCents, isValidPlanType, LG_SUBSCRIPTION_STATUS, LG_SUBSCRIPTION_PLANS, LG_SUBSCRIPTION_PLAN } from '../constants/lgSubscriptions.js';
import { resolvePaymentOffer, isSelectedOffer } from './selectedPartnerOffer.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, actorTypeFromPartnerRole } from '../constants/auditEvents.js';

/**
 * Fetches a partner's current subscription row, or null if they've never
 * subscribed. Adds a derived `access_active` boolean so callers (the
 * business-readable endpoint, requireActiveSubscription) don't each need
 * to re-implement the cancel_at_period_end / current_period_end logic.
 *
 * @returns {Promise<object|null>}
 */
export async function getSubscriptionByPartnerId(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('*')
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return { ...data, access_active: computeAccessActive(data) };
}

/**
 * Client doc "LG - Review" point 5 — the most recent FIRST-payment
 * subscription attempt for a partner (see `lg_subscription_attempts`' own
 * migration for why this exists). Only meaningful while there's no real
 * active subscription yet — once `lg_subscriptions.status` is genuinely
 * 'active'/'past_due', the attempt that got them there is history, not a
 * live status to poll.
 */
export async function getLatestSubscriptionAttempt(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_subscription_attempts')
    .select('mollie_payment_id, status, plan_type, price_cents, created_at, updated_at')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { mollie_payment_id: molliePaymentId, ...attempt } = data;

  // A business that opened the Mollie page and left (closed the tab, pressed back, cancelled) used to be stuck on
  // "Processing payment" for good: Mollie only calls the webhook when a payment changes status, and an abandoned payment
  // stays 'open'. While the stored status is still open/pending, ask Mollie directly what it really is - a closed
  // outcome (cancelled / failed / expired) is saved on the attempt, and a payment that is simply still open hands back
  // its checkout link so the page can offer "continue" or "start over". A paid payment is left to the webhook as before.
  if (['open', 'pending'].includes(attempt.status)) {
    try {
      const payment = await onPlatformAccounts((client) => client.payments.get(molliePaymentId));
      if (['failed', 'canceled', 'expired'].includes(payment.status)) {
        await supabaseAdmin.from('lg_subscription_attempts').update({ status: payment.status, updated_at: new Date().toISOString() }).eq('mollie_payment_id', molliePaymentId);
        attempt.status = payment.status;
      } else if (payment.status === 'open') {
        attempt.checkout_url = payment.getCheckoutUrl?.() ?? payment._links?.checkout?.href ?? null;
      }
    } catch (err) {
      console.error('[lg.subscription] reconcile attempt with Mollie failed (non-fatal):', err.message);
    }
  }
  return attempt;
}

/**
 * "Start again" on an unfinished or closed first payment: drops the business's own non-paid payment attempt(s) so the plan
 * card is shown again. An open/pending payment is cancelled on Mollie first (one that cannot be cancelled there is simply
 * left to expire - it is never shown or used again here). Never touches a paid attempt or an active subscription.
 */
export async function discardOpenSubscriptionAttempts(partnerId) {
  const { data: attempts, error } = await supabaseAdmin
    .from('lg_subscription_attempts')
    .select('id, mollie_payment_id, status')
    .eq('partner_id', partnerId)
    .in('status', ['open', 'pending', 'canceled', 'failed', 'expired']);
  if (error) throw error;
  for (const attempt of attempts ?? []) {
    if (['open', 'pending'].includes(attempt.status)) {
      try {
        await onPlatformAccounts((client) => client.payments.cancel(attempt.mollie_payment_id));
      } catch (err) {
        console.error('[lg.subscription] Mollie cancel of an abandoned attempt failed (non-fatal):', err.message);
      }
    }
    await supabaseAdmin.from('lg_subscription_attempts').delete().eq('id', attempt.id);
  }
  return { discarded: attempts?.length ?? 0 };
}

/**
 * A business retains access while status is 'active' or 'past_due'
 * (Mollie is still retrying — see constants/lgSubscriptions.js for why LG
 * grants a grace period LC's own pass billing doesn't), OR while
 * cancel_at_period_end is set but current_period_end hasn't passed yet
 * ("cancel = don't renew", not an immediate cutoff). Once
 * current_period_end has passed for a cancelled subscription, access is
 * false even though no background job has flipped `status` to 'expired'
 * yet — this function is the single source of truth callers should use
 * instead of reading `status` directly.
 */
function computeAccessActive(subscription) {
  if (subscription.status === LG_SUBSCRIPTION_STATUS.ACTIVE || subscription.status === LG_SUBSCRIPTION_STATUS.PAST_DUE) {
    return true;
  }
  if (subscription.status === LG_SUBSCRIPTION_STATUS.CANCELLED) {
    if (!subscription.current_period_end) return false;
    return new Date(subscription.current_period_end) > new Date();
  }
  return false; // 'expired', or any unrecognized status
}

export { computeAccessActive };

/**
 * Starts plan selection: creates (or reuses) a Mollie customer for this
 * partner and creates the first, one-off-shaped Mollie payment
 * (sequenceType: 'first') for the full annual price. Mirrors
 * checkout.controller.js's subscription-pass pattern exactly — the
 * lg_subscriptions row itself is only created once this first payment
 * clears (services/lg.subscription.webhook.service.js:activateSubscription),
 * same "row created on 'paid', not before" convention gift_instances and
 * passes both already follow.
 *
 * The Mollie customer record is created under the BUSINESS's own registered
 * name/email (the `partners` row), not the currently logged-in staff
 * member's — a manager selecting a plan on the owner's behalf must not
 * create the Mollie customer under the manager's own identity.
 *
 * Client decision (2026-11-06): €99 excl. VAT applies to all businesses for
 * now, including one resubscribing after a lapse, so 'day_one' stays
 * available on a resubscribe. Regular (€179) is the later list price.
 *
 * @param {object} opts
 * @param {string} opts.partnerId
 * @param {string} opts.planType - one of LG_SUBSCRIPTION_PLAN
 * @param {string} [opts.redirectUrl] - where Mollie sends the payer afterwards. Defaults to the merchant's own
 *   plan page; the Admin-assisted wizard passes its own page so the admin lands back where they started.
 * @returns {Promise<{ checkoutUrl: string }>}
 */
export async function startPlanSelection({ partnerId, planType, redirectUrl, termsAccepted = false }) {
  if (!isValidPlanType(planType)) {
    const err = new Error(`Unknown plan_type: ${planType}`);
    err.status = 400;
    throw err;
  }

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('name, email, onboarding_status')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partner) {
    const err = new Error('Partner not found');
    err.status = 404;
    throw err;
  }

  // TASK 38 (Phase 8, part 3) — the client's own explicit requirement: "no
  // payment option exposed any earlier in the flow." This endpoint is
  // deliberately NOT gated by requireActiveSubscription (see routes/
  // business.js's own comment on this route — gating plan-selection on an
  // active subscription would make it impossible to ever get one), so
  // 'live' (the existing, unrestricted case — every current merchant
  // selecting/renewing a plan) must stay completely unaffected. Only a
  // still-onboarding business that HASN'T been admin-approved yet
  // (draft/in_review/changes_required/rejected) is newly rejected here —
  // a real backend gate, not just a hidden frontend link, so calling this
  // endpoint directly can't skip TASK 36's review step.
  if (partner.onboarding_status !== 'live' && partner.onboarding_status !== 'approved_awaiting_payment') {
    const err = new Error('This business has not been approved for payment yet.');
    err.status = 403;
    err.code = 'onboarding_incomplete';
    throw err;
  }

  // Reuse an existing Mollie customer if this partner already has one on a
  // (possibly cancelled/expired) prior subscription — avoids creating
  // duplicate Mollie customer records for the same business on resubscribe.
  // Also the basis for the Day One continuity check below: any existing
  // row at all means this is a resubscribe, not a first-ever signup.
  const { data: existing } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('mollie_customer_id, status, current_period_end')
    .eq('partner_id', partnerId)
    .maybeSingle();

  // Client doc "LG - Review" point 5, payment integrity — "each payment
  // attempt must have a unique ID and payment processing must be
  // idempotent to prevent duplicate purchases or activations." Real,
  // confirmed gap: nothing here ever stopped a business that already has
  // real, active access from starting ANOTHER Mollie payment — every call
  // unconditionally created a brand-new payment regardless of current
  // subscription state. Guards the one real double-purchase risk this
  // endpoint had; a merchant re-opening/re-submitting the "Subscribe"
  // button after already paying gets a clear `already_active` error
  // instead of a second real charge.
  if (existing && computeAccessActive(existing)) {
    const err = new Error('This business already has an active subscription.');
    err.status = 409;
    err.code = 'already_active';
    throw err;
  }

  // Selected Partners (15 Dec 2026): an approved, unpaid business pays exactly its assigned offer snapshot. A Selected
  // offer charges its fee incl. 21% VAT and needs the subscription terms accepted; Standard (and a business approved
  // before offers existed) keeps the existing EUR 99 flow. The amount never comes from the browser.
  // Client decision (17 Dec 2026), rejoining: a live business whose subscription lapsed pays the Standard rate, unless Admin
  // assigned it a new offer (reissuePartnerOffer allows that for a lapsed business); then that offer is paid, same as in Step 4.
  let offer = null;
  if (partner.onboarding_status === 'approved_awaiting_payment' || partner.onboarding_status === 'live') {
    const resolved = await resolvePaymentOffer(partnerId);
    if (resolved.error) {
      const err = new Error('This offer cannot be paid right now. LocalGifts has been notified.');
      err.status = 409;
      err.code = resolved.error;
      throw err;
    }
    if (isSelectedOffer(resolved.offer)) offer = resolved.offer;
  }
  if (offer && !termsAccepted) {
    const err = new Error('Accept the subscription terms to continue.');
    err.status = 400;
    err.code = 'terms_not_accepted';
    throw err;
  }

  const effectivePlanType = offer ? LG_SUBSCRIPTION_PLAN.DAY_ONE : planType;
  // Client decision (17 Dec 2026): plan prices are excl. VAT; the business pays price + 21% VAT (Standard EUR 119.79).
  const priceCents = offer ? offer.total_cents : getPlanGrossCents(planType);
  const amountValue = (priceCents / 100).toFixed(2);
  const planLabel = offer ? `Selected Partner (${offer.free_months} months free)` : LG_SUBSCRIPTION_PLANS[planType].label;

  // Mollie Connect (8 Dec 2026): from the switch-over, new subscriptions run on the LocalGifts platform account. A Mollie customer only
  // exists on the account it was made on, so a customer from the old account is replaced by a new one there.
  const account = subscriptionAccount();
  const subClient = platformClient(account);
  let mollieCustomerId = existing?.mollie_customer_id ?? null;
  if (mollieCustomerId) {
    try { await subClient.customers.get(mollieCustomerId); } catch { mollieCustomerId = null; }
  }
  if (!mollieCustomerId) {
    const mollieCustomer = await subClient.customers.create({ name: partner.name, email: partner.email });
    mollieCustomerId = mollieCustomer.id;
  }

  const molliePayment = await subClient.payments.create({
    amount: { currency: 'EUR', value: amountValue },
    customerId: mollieCustomerId,
    sequenceType: 'first',
    description: `Localgifts — ${planLabel} subscription (year 1)`,
    // Real bug found and fixed while wiring up the standalone app's billing
    // UI: this used to hardcode `${FRONTEND_URL}/lg/business/subscription/
    // thank-you` — a path from when LG lived inside the LC `admin/` app.
    // FRONTEND_URL is the LC *customer-facing* app (used everywhere else in
    // this codebase for that purpose, e.g. lib/email.js's reveal links) —
    // reusing it here would land a merchant back on the wrong app entirely
    // post-payment. LG_BUSINESS_APP_URL is the standalone app's own URL;
    // lands back on the plan-selection screen, which polls the real
    // subscription status and shows success once Mollie's webhook lands.
    //
    // 2026-09-07, TASK 38, direct user bug report (a real Mollie test
    // payment 404'd on return): this was STILL missing the `/business`
    // prefix TASK 22 added when the merchant app relocated to `/business`
    // (local-gifts now hosts both the customer app at its root AND the
    // merchant app under `/business` — the real page lives at
    // `src/app/business/(protected)/(wizard)/activation/plan/page.js`, not
    // a root-level `/activation/plan`). Confirmed live: the un-prefixed
    // URL genuinely 404s; this one resolves.
    // 2026-09-15 hardening: dropped the `|| process.env.FRONTEND_URL`
    // fallback that made this exact line the original production bug
    // (LG_BUSINESS_APP_URL was unset, silently fell back to the OTHER
    // app's URL). It's now confirmed set in production; no fallback needed
    // — failing loudly if it's ever unset again beats silently redirecting
    // a merchant to the wrong app.
    // An approved business that is still onboarding comes back to the Launch Partner page (where the payment status is shown
    // under the onboarding header); an existing business renewing comes back to the plan page, as before.
    redirectUrl: redirectUrl ?? `${process.env.LG_BUSINESS_APP_URL}${partner.onboarding_status === 'approved_awaiting_payment' ? '/business/onboarding/activate' : '/business/activation/plan'}`,
    webhookUrl: webhookUrlFor(account),
    metadata: {
      kind: 'lg_subscription',
      partnerId,
      planType: effectivePlanType,
      priceCents,
      mollieCustomerId,
      ...(offer ? { offerId: offer.id, offerVersion: offer.version } : {}),
    },
  });

  // Client doc "LG - Review" point 5 — a real, tracked attempt row, created
  // BEFORE redirecting to Mollie (same "create the record first, let the
  // webhook update it" discipline gift purchases already follow via their
  // own `payments` row). Without this, a failed/expired/cancelled FIRST
  // subscription payment left literally no trace anywhere for the
  // plan-selection screen to poll — see this table's own migration
  // (161_lg_subscription_attempts.sql) for the full, confirmed gap.
  const { error: attemptError } = await supabaseAdmin.from('lg_subscription_attempts').insert({
    partner_id: partnerId,
    mollie_payment_id: molliePayment.id,
    plan_type: effectivePlanType,
    price_cents: priceCents,
    status: 'open',
    ...(offer ? { offer_id: offer.id, terms_accepted_at: new Date().toISOString() } : {}),
  });
  if (attemptError) console.error('[lg.subscription] startPlanSelection: failed to record subscription attempt (non-fatal, payment still proceeds):', attemptError.message);

  return { checkoutUrl: molliePayment._links.checkout?.href };
}

/**
 * Cancels a subscription — stops future Mollie billing immediately but
 * leaves access in place until current_period_end (see
 * computeAccessActive above). Idempotent: calling this on an
 * already-cancelled subscription just re-confirms the flag, no error.
 *
 * @returns {Promise<object|null>} the updated row, or null if the partner has no subscription
 */
export async function cancelSubscription(partnerId, actor) {
  const subscription = await getSubscriptionByPartnerId(partnerId);
  if (!subscription) return null;

  if (subscription.mollie_subscription_id && subscription.mollie_customer_id) {
    try {
      await onPlatformAccounts((client) => client.customerSubscriptions.cancel(subscription.mollie_subscription_id, {
        customerId: subscription.mollie_customer_id,
      }));
    } catch (err) {
      // Already cancelled at Mollie (e.g. a retry, or cancelled from the
      // Mollie dashboard) is not a failure case for this endpoint — log and
      // continue so our own record still gets updated.
      console.warn('[lg.subscription] Mollie cancel warning (continuing):', err.message);
    }
  }

  const { data, error } = await supabaseAdmin
    .from('lg_subscriptions')
    .update({
      status: LG_SUBSCRIPTION_STATUS.CANCELLED,
      cancel_at_period_end: true,
      cancelled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('partner_id', partnerId)
    .select()
    .single();

  if (error) throw error;

  if (actor) {
    await logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.SUBSCRIPTION,
      entityId: data.id,
      action: AUDIT_ACTION.SUBSCRIPTION_CANCELLED,
      actorId: actor.actorId,
      // Critical Blocker #3 — an admin-initiated cancellation passes
      // `actor.actorType` directly (ACTOR_TYPE.ADMIN); `actorTypeFromPartnerRole`
      // only knows the 3 business roles and would otherwise silently
      // misattribute an admin's own action to ACTOR_TYPE.SYSTEM.
      actorType: actor.actorType ?? actorTypeFromPartnerRole(actor.role),
      metadata: { plan_type: data.plan_type, current_period_end: data.current_period_end },
    });
  }

  return { ...data, access_active: computeAccessActive(data) };
}

/**
 * Paginated invoice history for a partner, newest first.
 */
export async function listInvoices(partnerId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await supabaseAdmin
    .from('lg_billing_invoices')
    .select('id, amount_cents, currency, status, mollie_payment_id, created_at, paid_at', { count: 'exact' })
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw error;
  return { invoices: data ?? [], page, limit, total: count ?? 0 };
}
