/**
 * controllers/admin.subscriptions.controller.js
 *
 * Started as admin READ-ONLY visibility into a business's LocalGifts
 * subscription (Phase 2, TASK 3) — plan changes/cancellation were
 * business-initiated (controllers/business.subscription.controller.js) or
 * webhook-driven only.
 *
 * Critical Blocker #3 ("Admin must have full manual control over ALL
 * Business data") adds one real admin action here: cancel. Reuses
 * `cancelSubscription` (`lg.subscription.service.js`) as-is — the exact
 * same Mollie-cancel + DB-update logic the business's own cancel endpoint
 * calls, just with `actor.actorType` set to ADMIN so the resulting audit
 * row is attributed correctly (see that function's own comment). No
 * separate admin-side plan-change/create endpoint exists — an admin
 * wanting a business on a different plan uses this cancel, then the
 * business (or the business's own onboarding "Choose a plan" flow) selects
 * a fresh one; inventing a second start-subscription path here would risk
 * a real Mollie double-subscription, not a simplification.
 */

import { getSubscriptionByPartnerId, listInvoices, cancelSubscription } from '../services/lg.subscription.service.js';
import { partnerExists } from '../services/business.capabilities.service.js';
import { ACTOR_TYPE } from '../constants/auditEvents.js';

// ─── GET /api/admin/partners/:id/subscription ──────────────────────────────

export async function getPartnerSubscription(req, res) {
  try {
    const { id } = req.params;
    if (!(await partnerExists(id))) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const subscription = await getSubscriptionByPartnerId(id);
    const { invoices } = await listInvoices(id, { page: 1, limit: 20 });

    return res.status(200).json({ partner_id: id, subscription, recent_invoices: invoices });
  } catch (err) {
    console.error('[admin.subscriptions] getPartnerSubscription error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/partners/:id/subscription/cancel ──────────────────────

export async function cancelPartnerSubscription(req, res) {
  try {
    const { id } = req.params;
    if (!(await partnerExists(id))) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const adminId = req.admin?.sub ?? null;
    const result = await cancelSubscription(id, { actorId: adminId, actorType: ACTOR_TYPE.ADMIN });
    if (!result) {
      return res.status(404).json({ error: 'no_subscription', message: 'This business has no subscription to cancel' });
    }
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.subscriptions] cancelPartnerSubscription error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
