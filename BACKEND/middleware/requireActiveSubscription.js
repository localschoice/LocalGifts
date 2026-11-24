import { getSubscriptionByPartnerId } from '../services/lg.subscription.service.js';
import { isOnboardingInProgress } from '../services/business.onboarding.service.js';

/**
 * Subscription-billing gate — chained after requirePartnerAuth, alongside
 * (not replacing) requireBusinessCapability (Phase 2, TASK 2). Answers a
 * third, independent question: "is this business's billing current",
 * distinct from "does the business have the product" (capability) and
 * "can this staff member use it" (permission_templates). All three must
 * pass; each is tracked and can change independently — an admin disabling
 * `gifts` for a policy reason must never be conflated with a lapsed
 * subscription, and vice versa.
 *
 * Access is granted for 'active' and 'past_due' (Mollie is still retrying
 * — see constants/lgSubscriptions.js), and for a cancelled subscription
 * whose current_period_end hasn't passed yet ("cancel = don't renew, not
 * an immediate cutoff") — see
 * services/lg.subscription.service.js:computeAccessActive for the exact
 * rule this middleware defers to, rather than duplicating it here.
 */
export const requireActiveSubscription = async (req, res, next) => {
  try {
    // TASK 35 (Phase 8) — a business still completing onboarding has never
    // had the chance to select a plan (payment is deliberately not exposed
    // until 'approved_awaiting_payment', TASK 38's own gate) — bypassed
    // the same way, and for the same reason, as requireBusinessCapability
    // above. See business.onboarding.service.js:isOnboardingInProgress.
    if (await isOnboardingInProgress(req.partner.partnerId)) return next();

    const subscription = await getSubscriptionByPartnerId(req.partner.partnerId);
    if (!subscription?.access_active) {
      return res.status(403).json({
        status: 'error',
        error: 'subscription_inactive',
        message: 'Your Localgifts subscription is not active. Select a plan to continue.',
      });
    }
    return next();
  } catch (error) {
    console.error('[requireActiveSubscription] Unexpected error:', error.message);
    return res.status(500).json({ status: 'error', error: 'internal_error', message: 'Internal server error' });
  }
};
