import { submitForReview } from '../services/business.onboarding.service.js';
import { actorTypeFromPartnerRole } from '../constants/auditEvents.js';
import { getStorePreview, sendStorePreview } from '../services/business.storePreview.service.js';

// POST /api/business/onboarding/submit — TASK 35 Part C: draft/changes_required -> in_review.
export async function submit(req, res) {
  try {
    const actor = { actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role) };
    const result = await submitForReview(req.partner.partnerId, actor);
    return res.status(200).json(result);
  } catch (err) {
    if (err.status === 400) {
      return res.status(400).json({ status: 'error', error: err.code, message: err.message });
    }
    console.error('[business.onboarding.controller] submit error:', err);
    return res.status(500).json({ status: 'error', error: 'internal_error' });
  }
}

// GET /api/business/onboarding/store-preview - A3. Takes no id: the partner is the one on the session, so there is nothing for another
// business to guess. Owner only (the brief's "owning merchant"); a team member's own session gets 403.
export async function storePreview(req, res) {
  if (req.partner.role !== 'owner') {
    res.set('Cache-Control', 'private, no-store');
    return res.status(403).json({ status: 'error', error: 'forbidden' });
  }
  try {
    return sendStorePreview(res, await getStorePreview(req.partner.partnerId));
  } catch (err) {
    console.error('[business.onboarding.controller] storePreview error:', err);
    return res.status(500).json({ status: 'error', error: 'internal_error' });
  }
}

// The preview is read-only: anything but GET on this path is refused outright rather than falling through to a 404.
export function storePreviewReadOnly(req, res) {
  return res.status(405).set('Allow', 'GET').json({ status: 'error', error: 'read_only' });
}
