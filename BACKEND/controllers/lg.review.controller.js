/**
 * controllers/lg.review.controller.js
 *
 * Handles the public post-redemption review flow (brief §9). No account —
 * access is controlled by the review_token being unguessable, same pattern
 * as the reveal page.
 *
 * TASK 19 — Review Shape Resolution: the customer-facing submission now
 * requires exactly what spec §14/§20.5 wants — one 1-5 `overall_rating`,
 * one `would_recommend` boolean, one optional ≤250-char `comment` — instead
 * of the old four-rating requirement. `price_quality_rating`/
 * `category_quality_rating`/`service_rating` are no longer REQUIRED, but
 * are still accepted and persisted if a caller sends them: those columns
 * remain legitimate, merchant/admin-read data (services/business.lg.reviews.service.js,
 * services/admin.lg.service.js, and both frontend surfaces still read them —
 * re-confirmed via git grep during this task), so a caller providing them is
 * doing something valid, not making a mistake worth rejecting. Only
 * `overall_rating`/`would_recommend`/`comment` are validated here now.
 */

import { getReviewContext, submitReview, getLocationReviewAccess } from '../services/lg.review.service.js';
import { getLatestRedemptionAt } from '../services/lg.customer.service.js';

const COMMENT_MAX_LENGTH = 250;
// Kept for backward compatibility with a caller that still sends the three
// legacy dimensions — accepted, not required, not validated beyond "if
// present, must be a valid 1-5 int" (same shape rule as before, just no
// longer mandatory).
const OPTIONAL_LEGACY_RATING_FIELDS = ['price_quality_rating', 'category_quality_rating', 'service_rating'];

function validateReviewBody(body) {
  const { overall_rating, would_recommend, comment } = body;

  if (!Number.isInteger(overall_rating) || overall_rating < 1 || overall_rating > 5) {
    return 'overall_rating must be an integer between 1 and 5';
  }
  if (typeof would_recommend !== 'boolean') {
    return 'would_recommend is required and must be a boolean';
  }
  for (const field of OPTIONAL_LEGACY_RATING_FIELDS) {
    const value = body[field];
    if (value !== undefined && value !== null && (!Number.isInteger(value) || value < 1 || value > 5)) {
      return `${field} must be an integer between 1 and 5 if provided`;
    }
  }
  if (comment !== undefined && comment !== null) {
    if (typeof comment !== 'string') return 'comment must be a string';
    // Reject over-length rather than silently truncate — matches this
    // codebase's existing fail-fast validation style (e.g.
    // controllers/lg.checkout.controller.js rejects a lapsed scheduled_at
    // rather than silently clamping it to "now"); truncating would silently
    // discard part of what the customer wrote without telling them, which
    // is worse than asking them to shorten it before submitting.
    if (comment.length > COMMENT_MAX_LENGTH) {
      return `comment must be ${COMMENT_MAX_LENGTH} characters or fewer`;
    }
  }

  return null;
}

// ─── GET /api/lg/reviews/:review_token ────────────────────────────────────────

/**
 * TASK 30 (Part A) — `used_at` reuses `lg.customer.service.js:
 * getLatestRedemptionAt`'s exact same bulk lookup My Gift Detail (TASK 27)
 * and the reveal page (TASK 26) already rely on for "when was this
 * redeemed" — not a third version. `gift_instance_id` (needed only to run
 * that lookup) is deliberately dropped from the response — an internal id,
 * not part of this endpoint's public contract, same "don't leak more than
 * the frontend needs" posture the rest of this file already follows.
 */
export async function getReview(req, res) {
  try {
    const review = await getReviewContext(req.params.review_token);
    if (!review) {
      return res.status(404).json({ error: 'Review invite not found' });
    }

    const { gift_instance_id, ...publicReview } = review;
    const usedAtByInstance = await getLatestRedemptionAt([gift_instance_id]);

    return res.status(200).json({
      ...publicReview,
      used_at: usedAtByInstance.get(gift_instance_id) ?? null,
    });
  } catch (err) {
    console.error('[lg.review] getReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/reviews/:review_token ───────────────────────────────────────

export async function postReview(req, res) {
  try {
    const validationError = validateReviewBody(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const {
      overall_rating, would_recommend, comment,
      price_quality_rating, category_quality_rating, service_rating,
    } = req.body;

    const result = await submitReview(req.params.review_token, {
      overall_rating,
      would_recommend,
      comment: comment ?? null,
      price_quality_rating: price_quality_rating ?? null,
      category_quality_rating: category_quality_rating ?? null,
      service_rating: service_rating ?? null,
    });

    if (result === 'not_found') {
      return res.status(404).json({ error: 'Review invite not found' });
    }
    if (result === 'already_submitted') {
      // REV-03: a review may be submitted exactly once. API_DOCS_LG.md §7
      // already documented this 409 — this fixes it from aspirational to real.
      return res.status(409).json({ error: 'Review already submitted for this gift' });
    }

    return res.status(200).json({ status: 'success', message: 'Review submitted' });
  } catch (err) {
    console.error('[lg.review] postReview error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/locations/:id/review-access (client 27 Nov 2026) ─────────────
/** Store Page "Schrijf een review": may the signed-in customer review this business, and with which review link. */
export async function getLocationReviewAccessHandler(req, res) {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id ?? '')) return res.status(404).json({ error: 'Location not found' });
  try {
    const result = await getLocationReviewAccess(req.params.id, req.customer?.customerId ?? null);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[lg.review] getLocationReviewAccess error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
