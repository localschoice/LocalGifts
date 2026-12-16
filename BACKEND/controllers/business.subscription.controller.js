/**
 * controllers/business.subscription.controller.js
 *
 * Business OS — LocalGifts subscription management (Phase 2, TASK 3).
 * Mounted under requirePartnerAuth in routes/business.js. Any authenticated
 * staff role can view status/invoices — read access stays open, matching
 * every other GET in this domain.
 *
 * ⚠️ Real gap found and fixed (post-Phase-4, direct user report): plan
 * selection and cancellation were left open to ANY authenticated role —
 * this task's original doc comment explicitly deferred "Owner-only
 * enforcement" as out of scope, and no later task ever picked it up. That
 * meant a Manager or even Staff member could cancel the business's paid
 * subscription with no role check at all. Fixed with the same inline
 * `role !== 'owner'` check `business.payouts.controller.js:
 * updatePayoutDetails` already established for the equivalent
 * money-affecting action — Owner-only, checked here rather than via a new
 * `requirePartnerPermission` pageKey, since 'billing'/'subscription' was
 * never added to `constants/teamPermissions.js`'s page matrix and adding
 * one now is a bigger change than this fix needs.
 */
function requireOwnerRole(req, res) {
  if (req.partner.role !== 'owner') {
    res.status(403).json({ error: 'owner_only', message: 'Only the business Owner can manage the subscription plan.' });
    return false;
  }
  return true;
}

import { getSubscriptionByPartnerId, startPlanSelection, cancelSubscription, listInvoices, getLatestSubscriptionAttempt, discardOpenSubscriptionAttempts } from '../services/lg.subscription.service.js';
import { isValidPlanType } from '../constants/lgSubscriptions.js';
import { getCurrentOffer, getOfferById, presentOffer } from '../services/selectedPartnerOffer.service.js';

// ─── GET /api/business/subscription ────────────────────────────────────────

export async function getMySubscription(req, res) {
  try {
    const subscription = await getSubscriptionByPartnerId(req.partner.partnerId);
    // Client doc "LG - Review" point 5 — only fetched when there's no real
    // active access yet; once genuinely active/past_due, the attempt that
    // got here is irrelevant history, not a status worth polling (also
    // avoids an extra query on every ordinary, already-subscribed
    // business's poll).
    let latestAttempt = subscription?.access_active ? null : await getLatestSubscriptionAttempt(req.partner.partnerId);
    // Selected Partners: the offer this business can pay now (Step 4), or the one its subscription was paid under.
    const current = subscription?.access_active ? null : await getCurrentOffer(req.partner.partnerId);
    // A held payment (made for an older offer version) stops blocking Step 4 once Admin approves a new offer after it.
    if (latestAttempt?.status === 'held' && current?.approved_at && latestAttempt.updated_at
      && new Date(current.approved_at) > new Date(latestAttempt.updated_at)) latestAttempt = null;
    const offer = presentOffer(current ?? (subscription?.offer_id ? await getOfferById(subscription.offer_id) : null));
    return res.status(200).json({ subscription, latest_attempt: latestAttempt, offer });
  } catch (err) {
    console.error('[business.subscription] getMySubscription error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/business/subscription/select-plan ───────────────────────────

export async function selectPlan(req, res) {
  try {
    if (!requireOwnerRole(req, res)) return;

    const { plan_type } = req.body;
    if (!isValidPlanType(plan_type)) {
      return res.status(400).json({ error: `plan_type must be one of: day_one, regular` });
    }

    const { checkoutUrl } = await startPlanSelection({ partnerId: req.partner.partnerId, planType: plan_type, termsAccepted: req.body?.terms_accepted === true });
    if (!checkoutUrl) {
      console.error('[business.subscription] Mollie returned no checkout URL');
      return res.status(500).json({ error: 'Payment initiation failed' });
    }

    return res.status(200).json({ checkoutUrl });
  } catch (err) {
    // `code` (e.g. `already_active`) lets the frontend render the correct
    // PaymentStatus state (ALREADY_PAID) instead of a generic error toast —
    // client doc "LG - Review" point 5.
    if (err.status) return res.status(err.status).json({ error: err.code ?? err.message, message: err.message });
    console.error('[business.subscription] selectPlan error:', err);
    return res.status(500).json({ error: 'Payment initiation failed' });
  }
}

// ─── POST /api/business/subscription/discard-attempt ───────────────────────
// "Start again" on an unfinished first payment: drops the open payment so the plan card shows again.

export async function discardAttempt(req, res) {
  try {
    if (!requireOwnerRole(req, res)) return;
    const result = await discardOpenSubscriptionAttempts(req.partner.partnerId);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[business.subscription] discardAttempt error:', err);
    return res.status(500).json({ error: 'Could not reset the payment' });
  }
}

// ─── POST /api/business/subscription/cancel ────────────────────────────────

export async function cancel(req, res) {
  try {
    if (!requireOwnerRole(req, res)) return;

    const subscription = await cancelSubscription(req.partner.partnerId, { actorId: req.partner.profileId, role: req.partner.role });
    if (!subscription) {
      return res.status(404).json({ error: 'No subscription found for this business' });
    }
    return res.status(200).json({ subscription });
  } catch (err) {
    console.error('[business.subscription] cancel error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/business/subscription/invoices ───────────────────────────────

export async function getInvoices(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const result = await listInvoices(req.partner.partnerId, { page, limit });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[business.subscription] getInvoices error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
