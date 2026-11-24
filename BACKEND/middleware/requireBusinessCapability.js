import { hasCapability } from '../services/business.capabilities.service.js';
import { isOnboardingInProgress } from '../services/business.onboarding.service.js';

/**
 * Business-level product gate — chained after requirePartnerAuth (needs
 * req.partner.partnerId). Answers "does this business have the product at
 * all", which is a different question from requirePartnerPermission's
 * "can this staff member use it" (constants/teamPermissions.js). Apply
 * both, business capability first:
 *
 *   router.post('/locations/:locationId/lg/gifts',
 *     requirePartnerAuth,
 *     requireBusinessCapability(CAPABILITY.GIFTS),
 *     requirePartnerPermission('lg_gifts'),
 *     businessLgController.createGift);
 *
 * @param {string} capability - one of constants/businessCapabilities.js:CAPABILITY
 */
export const requireBusinessCapability = (capability) => async (req, res, next) => {
  try {
    // TASK 35 (Phase 8) — a business still completing onboarding (anything
    // other than 'live') must be able to create its required first Gift
    // before any admin has explicitly granted this capability — see
    // business.onboarding.service.js:isOnboardingInProgress's own doc
    // comment for the full reasoning and the real, disclosed gap this
    // leaves open for TASK 36/38.
    if (await isOnboardingInProgress(req.partner.partnerId)) return next();

    const enabled = await hasCapability(req.partner.partnerId, capability);
    if (!enabled) {
      return res.status(403).json({
        status: 'error',
        error: 'capability_disabled',
        message: 'Your business does not have access to this feature. Contact support to enable it.',
      });
    }
    return next();
  } catch (error) {
    console.error('[requireBusinessCapability] Unexpected error:', error.message);
    return res.status(500).json({ status: 'error', error: 'internal_error', message: 'Internal server error' });
  }
};
