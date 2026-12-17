/**
 * constants/lgSubscriptions.js
 *
 * LocalGifts merchant subscription plans (Phase 2, TASK 3) — per the
 * client's spec (docs/LG_ARCHITECTURE_PLAN.md §5 "New: Subscriptions &
 * Billing"): a "Day One" founding rate and a "Regular" rate, billed
 * annually via Mollie. Mirrors constants/passes.js's pattern.
 *
 * Day One eligibility — two separate questions, one resolved, one still open:
 *
 * 1. CONTINUITY (resolved, confirmed against the source spec §9.1/§14.6):
 *    "Founding rate remains while the subscription stays continuously
 *    active." A business only keeps the €99 Day One rate while its
 *    subscription never lapses — if it cancels/expires and the business
 *    resubscribes later, that new subscription can only be 'regular',
 *    never 'day_one' again, no matter what plan they held before lapsing.
 *    Enforced in services/lg.subscription.service.js:startPlanSelection
 *    (rejects with `day_one_no_longer_eligible` rather than silently
 *    downgrading, so the frontend can explain why to the merchant).
 *
 * 2. STARTING ELIGIBILITY (still open, flagged, not silently resolved):
 *    who is allowed to pick 'day_one' on their FIRST-EVER signup — any
 *    business at any time (a permanent lower tier), or only during a
 *    limited launch window/quota (first N businesses, before a cutoff
 *    date)? Nothing in docs/LG_ARCHITECTURE_PLAN.md or the source spec
 *    referenced from it answers this. Implemented as open-to-anyone at
 *    first signup — the simplest, most reversible interpretation: adding
 *    a real eligibility check later (a date, a count) requires no schema
 *    change, just a guard in front of `startPlanSelection()`, whereas
 *    guessing a restrictive rule now and being wrong would mean unwinding
 *    incorrectly-rejected signups. Flagged for the client/product owner
 *    to confirm.
 */

export const LG_SUBSCRIPTION_PLAN = {
  DAY_ONE: 'day_one',
  REGULAR: 'regular',
};

export const LG_SUBSCRIPTION_PLAN_KEYS = Object.values(LG_SUBSCRIPTION_PLAN);

/** Prices in euro cents, billed annually. Change here to update pricing across the app. */
export const LG_SUBSCRIPTION_PLANS = {
  [LG_SUBSCRIPTION_PLAN.DAY_ONE]: { price_cents: 9900, label: 'Day One', description: 'Founding-member annual rate' },
  [LG_SUBSCRIPTION_PLAN.REGULAR]: { price_cents: 17900, label: 'Regular', description: 'Standard annual rate' },
};

export function getPlanPriceCents(planType) {
  const plan = LG_SUBSCRIPTION_PLANS[planType];
  if (!plan) throw new Error(`getPlanPriceCents: unknown plan_type "${planType}"`);
  return plan.price_cents;
}

export function isValidPlanType(value) {
  return LG_SUBSCRIPTION_PLAN_KEYS.includes(value);
}

/**
 * `lg_subscriptions.status`:
 *   active    — billing current, full access
 *   past_due  — a recurring charge failed; Mollie is retrying automatically.
 *               Access is NOT cut immediately (see requireActiveSubscription) —
 *               deliberately diverges from how LC's own recurring pass
 *               billing behaves (webhook.service.js:invalidateRecurringPass
 *               invalidates the pass on the FIRST failed/canceled/expired
 *               recurring charge, with no grace period). LG gets a grace
 *               period because a merchant losing gift-selling access on a
 *               single missed card charge is a harsher outcome than a
 *               customer's pass lapsing, and Mollie's built-in retry
 *               schedule is exactly the mechanism a grace period should
 *               lean on. See BACKEND/API_DOCS_LG.md's Subscriptions section
 *               for the full comparison.
 *   cancelled — cancel_at_period_end was set; billing has already stopped
 *               at Mollie, but access continues until current_period_end
 *               ("cancel = don't renew", per the task's explicit choice) —
 *               see requireActiveSubscription for how this is evaluated.
 *   expired   — current_period_end has passed with no active billing.
 */
export const LG_SUBSCRIPTION_STATUS = {
  ACTIVE:    'active',
  PAST_DUE:  'past_due',
  CANCELLED: 'cancelled',
  EXPIRED:   'expired',
};

export const LG_SUBSCRIPTION_STATUS_KEYS = Object.values(LG_SUBSCRIPTION_STATUS);

/** Statuses under which a business still has access — see requireActiveSubscription. */
export const LG_SUBSCRIPTION_ACCESS_STATUSES = [LG_SUBSCRIPTION_STATUS.ACTIVE, LG_SUBSCRIPTION_STATUS.PAST_DUE, LG_SUBSCRIPTION_STATUS.CANCELLED];

/** `lg_billing_invoices.status`. */
export const LG_INVOICE_STATUS = {
  PENDING: 'pending',
  PAID:    'paid',
  FAILED:  'failed',
};

export const LG_INVOICE_STATUS_KEYS = Object.values(LG_INVOICE_STATUS);

/** Mollie subscription billing interval — annual, per the client's €/year pricing. No `times` limit is set when creating the Mollie subscription (see services/lg.webhook.service.js), so it renews indefinitely until cancelled. */
export const LG_SUBSCRIPTION_INTERVAL = '12 months';

/**
 * Client decision (17 Dec 2026): plan prices are EXCLUDING VAT; a business pays the price plus 21% VAT
 * (Standard EUR 99 excl. = EUR 119.79 incl.). Same rounding as the Selected Partner offers (selectedPartnerOffer.service.js).
 */
export const LG_SUBSCRIPTION_VAT_RATE_BPS = 2100;

export function vatOnCents(netCents) {
  return Math.round((netCents * LG_SUBSCRIPTION_VAT_RATE_BPS) / 10000);
}

/** What the business actually pays for a plan: net price + VAT. */
export function getPlanGrossCents(planType) {
  const net = getPlanPriceCents(planType);
  return net + vatOnCents(net);
}
