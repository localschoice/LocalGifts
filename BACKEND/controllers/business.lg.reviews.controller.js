/**
 * controllers/business.lg.reviews.controller.js
 *
 * GET /api/business/locations/:locationId/lg/reviews (Phase 4, TASK 15,
 * Gap 1). Read-only, per rule 63 — no other verbs on this route.
 */

import { assertOwnedLocation } from '../services/business.lg.service.js';
import { listReviewsForLocation } from '../services/business.lg.reviews.service.js';

export async function listReviews(req, res, next) {
  try {
    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return res.status(404).json({ status: 'error', error: 'location_not_found' });

    const { page, limit } = req.query;
    const result = await listReviewsForLocation(req.params.locationId, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}
