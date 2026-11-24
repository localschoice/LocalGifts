/**
 * services/business.lg.reviews.service.js
 *
 * Merchant-facing Reviews (Phase 4, TASK 15 — spec §9.2). Read-only per
 * rule 63 ("The Business app is read-only for reviews in 1.0") — no
 * reply/moderation write path exists here or anywhere else in this file.
 *
 * Gap 1 from the task brief: `gift_reviews` is a real, already-queried
 * table (`jobs/lgWeeklySummary.js` counts submitted reviews for the
 * digest; `admin.lg.service.js:listReviews` already lists them
 * cross-location for Admin) but no merchant-facing endpoint existed.
 * This mirrors `admin.lg.service.js:listReviews`'s own field selection —
 * not re-derived — scoped to one owned location instead of admin's
 * cross-location view, and adds the aggregate rule 63's "read-only
 * aggregates and individual reviews" wording asks for (admin's version
 * has no aggregate; this one does, since a merchant's own page is
 * specifically about seeing their own average).
 *
 * "Individual reviews" is scoped to SUBMITTED ones only (`submitted_at IS
 * NOT NULL`) — an un-submitted invite isn't a review yet, just a pending
 * request; showing it in a "Reviews" list would misrepresent silence as
 * content. The aggregate (average `overall_rating`, count) is likewise
 * computed over submitted reviews only, for the same reason.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const REVIEW_FIELDS = `
  id, price_quality_rating, category_quality_rating, service_rating, overall_rating,
  would_recommend, submitted_at, invite_sent_at,
  gift_instance:gift_instances(gift_id_public, gift:gifts(title_nl, title_en))
`;

/**
 * @param {string} locationId
 * @param {object} opts
 * @param {number} [opts.page]
 * @param {number} [opts.limit]
 * @returns {Promise<{ reviews: object[], page: number, limit: number, total: number, summary: { average_rating: number|null, count: number } }>}
 */
export async function listReviewsForLocation(locationId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const [{ data: reviews, error, count }, { data: allSubmitted, error: aggErr }] = await Promise.all([
    supabaseAdmin
      .from('gift_reviews')
      .select(REVIEW_FIELDS, { count: 'exact' })
      .eq('location_id', locationId)
      .not('submitted_at', 'is', null)
      .is('hidden_at', null) // point 42 — a merchant should not see a review Admin hid for abuse/spam
      .order('submitted_at', { ascending: false })
      .range(from, to),
    supabaseAdmin
      .from('gift_reviews')
      .select('overall_rating')
      .eq('location_id', locationId)
      .not('submitted_at', 'is', null)
      .is('hidden_at', null),
  ]);
  if (error) throw error;
  if (aggErr) throw aggErr;

  const ratings = (allSubmitted ?? []).map((r) => r.overall_rating).filter((r) => typeof r === 'number');
  const averageRating = ratings.length ? Math.round((ratings.reduce((sum, r) => sum + r, 0) / ratings.length) * 10) / 10 : null;

  return {
    reviews: reviews ?? [],
    page,
    limit,
    total: count ?? 0,
    summary: { average_rating: averageRating, count: ratings.length },
  };
}
