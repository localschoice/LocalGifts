/**
 * controllers/admin.onboarding-reviews.controller.js
 *
 * Onboarding Admin (Track 04, TASK 3) — Review Queue list endpoint.
 * requireAdmin-gated (see routes/admin.js).
 */
import { listOnboardingReviewQueue, getOnboardingReviewDetail } from '../services/admin.onboardingReviews.service.js';
import { getStorePreview, sendStorePreview } from '../services/business.storePreview.service.js';

// GET /api/admin/onboarding/reviews
export async function listReviewQueue(req, res) {
  try {
    const { onboarding_status, sort, page, limit, search } = req.query;

    const result = await listOnboardingReviewQueue({
      onboardingStatus: onboarding_status || undefined,
      sort: sort === 'newest' ? 'newest' : 'oldest',
      page: page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit: limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
      search: search || undefined,
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.onboarding-reviews.controller] listReviewQueue error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// GET /api/admin/onboarding/reviews/:partnerId
export async function getReviewDetail(req, res) {
  try {
    const detail = await getOnboardingReviewDetail(req.params.partnerId);
    if (!detail) return res.status(404).json({ error: 'not_found', message: 'Partner not found' });
    return res.status(200).json(detail);
  } catch (err) {
    console.error('[admin.onboarding-reviews.controller] getReviewDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/admin/onboarding/reviews/:partnerId/store-preview - A3: the same read-only payload the owner sees.
export async function getStorePreviewForAdmin(req, res) {
  if (!UUID_PATTERN.test(req.params.partnerId)) return sendStorePreview(res, null);
  try {
    return sendStorePreview(res, await getStorePreview(req.params.partnerId));
  } catch (err) {
    console.error('[admin.onboarding-reviews.controller] getStorePreviewForAdmin error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
