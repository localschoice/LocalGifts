/**
 * controllers/business.lg.controller.js
 *
 * Business OS Localgifts management — Activate → Create Gift → Preview →
 * Publish → Manage (brief §8). Mounted under routes/business.js, gated by
 * requirePartnerAuth + requirePartnerPermission('lg_gifts').
 */

import { startGiftVideoUpload, completeGiftVideoUpload, withGiftVideo } from '../services/business.giftVideo.service.js';
import * as lgService from '../services/business.lg.service.js';
import { getActiveChangeRequestsForGifts, getCurrentChangeRequestForLocation, dismissGiftChangeRequest } from '../services/giftChange.service.js';
import { isOnboardingInProgress, getOnboardingReadiness } from '../services/business.onboarding.service.js';
import { GIFT_TYPES, MIN_GIFT_VALIDITY_DAYS, VALUE_GIFT_DENOMINATIONS_CENTS } from '../constants/localgifts.js';

import { actorTypeFromPartnerRole } from '../constants/auditEvents.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';
import { uploadLocationImage } from '../lib/storage.js';

// sendIdempotent is safe to call even on a route NOT gated by
// requireIdempotencyKey (it just sends the response with no persistence
// when req.idempotency is unset — see that function's doc comment) — used
// here unconditionally so every response path in this file, gated or not,
// goes through one consistent function.
async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await lgService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    await sendIdempotent(req, res, 404, { error: 'Location not found' });
    return null;
  }
  return location;
}

// Audit Logging (Phase 2, TASK 4) — { partnerId, actorId, actorType } shape
// every business.lg.service.js mutation's optional `actor` param expects.
function actorFromRequest(req) {
  return {
    partnerId: req.partner.partnerId,
    actorId: req.partner.profileId,
    actorType: actorTypeFromPartnerRole(req.partner.role),
  };
}

// Fields a business must never send (Admin classifies Gifts during review, client message LG_20 section 2). A request carrying one is
// rejected, not silently stripped: the Gift wizard sends none of them, so anything else is a client doing what the rule forbids.
const MATCHING_FIELDS = ['category', 'category_label_id', 'attribute_ids', 'outcome_keys', 'goal_wish_ids'];
function rejectMatchingInput(body, res) {
  const sent = MATCHING_FIELDS.filter((f) => body?.[f] !== undefined);
  if (sent.length === 0) return false;
  res.status(400).json({ status: 'error', error: 'category_admin_only', message: 'The category is chosen by LocalGifts during review.', fields: sent });
  return true;
}

/**
 * Task 1 drafts: what an unfinished Gift Maker sends. Empty strings and empty amount lists mean "not filled in yet" (null), so a draft
 * never trips a format rule for a field the business has not reached. `save_as_draft` itself is not a Gift field.
 */
function cleanDraftBody(raw) {
  const { save_as_draft: _flag, ...rest } = raw ?? {};
  const out = {};
  for (const [k, v] of Object.entries(rest)) {
    if (v === '' || (typeof v === 'number' && !Number.isFinite(v))) out[k] = null;
    else if (k === 'enabled_value_cents' && Array.isArray(v) && v.length === 0) out[k] = null;
    else out[k] = v;
  }
  for (const k of ['price_cents', 'value_cents', 'validity_days', 'quantity_limit', 'reference_value_cents']) {
    if (out[k] !== undefined && out[k] !== null && !(Number(out[k]) > 0)) out[k] = null;
  }
  return out;
}

function validateGiftFields(body, { partial = false, draft = false } = {}) {
  const errors = {};

  if (!partial || body.type !== undefined) {
    if (!GIFT_TYPES.includes(body.type)) errors.type = `type must be one of: ${GIFT_TYPES.join(', ')}`;
  }
  if (!partial) {
    if (!body.title_nl || !body.title_en) errors.title = 'title_nl and title_en are required';
    if (!body.price_cents || Number(body.price_cents) <= 0) errors.price_cents = 'price_cents must be greater than 0';
    if (body.type === 'value' && (!body.value_cents || Number(body.value_cents) <= 0)) {
      errors.value_cents = 'value_cents is required and must be greater than 0 for Value gifts';
    }
  } else {
    // A draft may leave the price empty (null) until it is filled in (Task 1).
    if (body.price_cents !== undefined && !(draft && body.price_cents === null) && Number(body.price_cents) <= 0) errors.price_cents = 'price_cents must be greater than 0';
    if (body.value_cents !== undefined && body.value_cents !== null && Number(body.value_cents) <= 0) {
      errors.value_cents = 'value_cents must be greater than 0';
    }
  }

  // W05: at least 24 months for Value and Offer. Checked wherever the request sets it, so create and edit alike.
  if (body.validity_days !== undefined && body.validity_days !== null && Number(body.validity_days) < MIN_GIFT_VALIDITY_DAYS) {
    errors.validity_days = 'A Gift must be valid for at least 24 months from issue / purchase.';
  }

  // Pre-launch 50-point check #15 fix — real gap found and confirmed live:
  // a Value gift's `value_cents` was only ever restricted to the fixed
  // €10/€25/€50/€100 set by the Gift wizard's own tile-picker UI (nothing
  // server-side enforced it), so a direct API call could set it to any
  // arbitrary amount. `price_cents` (selling price) is deliberately NOT
  // constrained here — it's the genuinely separate, freely-adjustable
  // concept this checklist point is asking to confirm.
  //
  // Only enforced here for CREATE (`!partial`) — a brand-new Gift has no
  // legacy value to preserve, so this is safe as an unconditional check.
  // For UPDATE, this is deliberately left to `business.lg.service.js:
  // updateGift`'s own change-aware check instead: 24 existing `gifts`
  // rows (real catalog content, not just test data) already have an
  // off-tier value from before this restriction existed, and this form is
  // fully controlled (resubmits every field, including an unchanged
  // value, on any save) — a blind check here would reject a harmless
  // resave of an unrelated field for those Gifts. The service layer reads
  // the CURRENT stored value first and only rejects a genuine attempted
  // CHANGE to a new, still-invalid number.
  if (!partial && body.value_cents !== undefined && body.value_cents !== null && !VALUE_GIFT_DENOMINATIONS_CENTS.includes(Number(body.value_cents))) {
    errors.value_cents = `value_cents must be one of the fixed voucher denominations: ${VALUE_GIFT_DENOMINATIONS_CENTS.join(', ')}`;
  }

  // Gift Wrapped 2.0 (#52 part B): Together eligibility is yes | no | unknown; the optional extra terms are short text.
  if (body.together_eligible !== undefined && !['yes', 'no', 'unknown'].includes(body.together_eligible)) {
    errors.together_eligible = "together_eligible must be 'yes', 'no' or 'unknown'";
  }
  for (const key of ['together_terms_nl', 'together_terms_en']) {
    if (body[key] !== undefined && body[key] !== null && (typeof body[key] !== 'string' || body[key].length > 500)) {
      errors[key] = `${key} must be text of at most 500 characters`;
    }
  }

  // Migration 173 — defense in depth, same posture as the DB's own
  // `flexible_markup_cents >= 0` CHECK; a client-facing 400 here is nicer
  // than a raw DB constraint error reaching the merchant.
  if (body.flexible_markup_cents !== undefined && body.flexible_markup_cents !== null && Number(body.flexible_markup_cents) < 0) {
    errors.flexible_markup_cents = 'flexible_markup_cents cannot be negative';
  }

  return errors;
}

// ─── GET /api/business/locations/:locationId/lg/gift-categories ───────────────

export const getGiftCategoryOptions = async (req, res, next) => {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const categories = await lgService.getGiftCategoryOptions(req.params.locationId);
    res.status(200).json({ categories });
  } catch (error) {
    next(error);
  }
};

/** What a Gift's own screens show: per Gift, because the banner has room for one request and a location can have several waiting. */
const toPendingChange = (request) => (request ? { id: request.id, status: request.status, decision_note: request.decision_note, fields: request.proposed_fields } : null);

// ─── GET /api/business/locations/:locationId/lg/gifts ─────────────────────────

export const listGifts = async (req, res, next) => {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;
    const gifts = await lgService.listGifts(req.params.locationId);

    // TASK 37 — one bulk query for the whole list, not N+1.
    const giftIds = gifts.map((g) => g.id);
    const [reviewRequests, changeRequests] = await Promise.all([lgService.getLatestReviewRequestsForGifts(giftIds), getActiveChangeRequestsForGifts(giftIds)]);
    const giftsWithReview = gifts.map((g) => ({ ...g, review_request: reviewRequests[g.id] ?? null, pending_change: toPendingChange(changeRequests[g.id]) }));

    res.status(200).json({ location, gifts: giftsWithReview });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/business/locations/:locationId/lg/gifts/:giftId ─────────────────

export const getGift = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const gift = await lgService.getGiftByIdAndLocation(req.params.giftId, req.params.locationId);
    if (!gift) return res.status(404).json({ error: 'Gift not found' });
    // Phase 4, TASK 16 — Gift Detail's "Redeemed"/"Revenue" stats, merged
    // onto the gift row (not a separate endpoint) since the frontend
    // always needs both together on this one screen.
    const stats = await lgService.getGiftStats(gift.id, req.params.locationId);
    // TASK 37 — surfaces whether a pending/rejected review exists for this
    // Gift, so the merchant's own Gift Detail page can show a real status
    // (not a new gifts.status value — a UI-derived state from this row).
    const reviewRequest = await lgService.getLatestGiftReviewRequest(gift.id);
    const changeRequests = await getActiveChangeRequestsForGifts([gift.id]);
    // #9: the Gift's video with a signed preview link (the bucket is private).
    const withVideo = await withGiftVideo(gift);
    res.status(200).json({ ...withVideo, ...stats, review_request: reviewRequest, pending_change: toPendingChange(changeRequests[gift.id]) });
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/business/locations/:locationId/lg/gifts ────────────────────────

export const createGift = async (req, res, next) => {
  try {
    if (rejectMatchingInput(req.body, res)) return;
    if (!(await requireOwnedLocation(req, res))) return;

    // Task 1 (18 Nov 2026) "Concept opslaan": an unfinished Gift may be saved as a draft before every required field is filled in. The
    // type is still required (it decides the whole Gift Maker), and every field that IS sent is checked for its format. A draft is
    // never published or submitted here: createGift always stores status 'draft'; review only starts through the existing publish.
    const saveAsDraft = req.body?.save_as_draft === true;
    const body = saveAsDraft ? cleanDraftBody(req.body) : req.body;
    const errors = validateGiftFields(body, { partial: saveAsDraft, draft: saveAsDraft });
    if (saveAsDraft && !GIFT_TYPES.includes(body.type)) errors.type = `type must be one of: ${GIFT_TYPES.join(', ')}`;
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    // Real, direct user-found bug (business "Tofa-3" ended up with 3 draft
    // Gifts for one onboarding location, same root cause as the earlier
    // "Flower It" incident this same endpoint was never actually fixed
    // for): nothing here ever stopped a business still completing
    // onboarding from creating a SECOND, THIRD Gift — every stale/duplicate
    // landing on `/business/gifts/create/details` (a leftover redirect, a
    // back-button revisit, a double submit) silently added another one,
    // and `getOnboardingReadiness` only ever treats EXACTLY 1 candidate
    // Gift as complete — 2+ became a permanent dead end the frontend could
    // only route AROUND (onboardingRoute.js's `resolveGiftStepTarget`),
    // never actually prevent. Enforced here, at the one real write path,
    // instead of trusting every caller to check first: once a candidate
    // Gift already exists during onboarding, creating another is refused
    // outright, with the existing Gift's id so the caller can send the
    // business there to edit instead.
    if (await isOnboardingInProgress(req.partner.partnerId)) {
      const readiness = await getOnboardingReadiness(req.partner.partnerId);
      if (readiness.giftCount > 0) {
        return res.status(409).json({
          status: 'error',
          error: 'gift_already_exists',
          message: 'You already have a Gift for your onboarding application — edit it instead of creating a new one.',
          gift_id: readiness.gift?.id ?? null,
        });
      }
    }

    const gift = await lgService.createGift(req.params.locationId, body);
    res.status(201).json(gift);
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/business/locations/:locationId/lg/gifts/image ──────────────────
// Not gift-scoped — see routes/business.js's doc comment on this route for
// why (uploaded before the gift row exists, during the wizard's Details step).

export const uploadGiftImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    const url = await uploadLocationImage(req.params.locationId, req.file.buffer, req.file.mimetype);
    res.status(200).json({ url });
  } catch (error) {
    next(error);
  }
};

// ─── #9 Gift video: POST /api/business/locations/:locationId/lg/gifts/video/start | /complete ──────────────
// Not gift-scoped (like the photo upload): the wizard uploads before the Gift row exists. Upload goes straight to private storage.

export const startGiftVideo = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await startGiftVideoUpload(req.params.locationId, { mimeType: req.body?.content_type, sizeBytes: Number(req.body?.size_bytes) }));
  } catch (error) {
    if (error.status && error.code) return res.status(error.status).json({ error: error.code, message: error.message });
    next(error);
  }
};

export const completeGiftVideo = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await completeGiftVideoUpload(req.params.locationId, String(req.body?.video_id ?? '')));
  } catch (error) {
    if (error.status && error.code) return res.status(error.status).json({ error: error.code, message: error.message });
    next(error);
  }
};

// ─── PATCH /api/business/locations/:locationId/lg/gifts/:giftId ───────────────

export const updateGift = async (req, res, next) => {
  try {
    if (rejectMatchingInput(req.body, res)) return;
    if (!(await requireOwnedLocation(req, res))) return;

    const existing = await lgService.getGiftByIdAndLocation(req.params.giftId, req.params.locationId);
    if (!existing) return res.status(404).json({ error: 'Gift not found' });

    // Task 1: "Concept opslaan" on an existing Gift only ever applies to a draft. A live, paused or in-review-approved Gift is never turned
    // back into a draft (and its edits keep going through the existing review route).
    const saveAsDraft = req.body?.save_as_draft === true;
    if (saveAsDraft && existing.status !== 'draft') {
      return res.status(409).json({ status: 'error', error: 'not_a_draft', message: 'Only a draft Gift can be saved as a draft.' });
    }
    const body = saveAsDraft ? cleanDraftBody(req.body) : req.body;

    const errors = validateGiftFields(body, { partial: true, draft: saveAsDraft });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const gift = await lgService.updateGift(req.params.giftId, req.params.locationId, body);
    res.status(200).json(gift);
  } catch (error) {
    // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — material-
    // field lock. Structured so the frontend (task 2) can tell the merchant
    // exactly which fields are locked, not just a generic message.
    if (error.code === 'field_locked') {
      return res.status(409).json({ status: 'error', error: 'field_locked', message: error.message, fields: error.fields });
    }
    next(error);
  }
};

// ─── POST .../gifts/:giftId/publish and /pause ─────────────────────────────────

async function transition(req, res, next, targetStatus) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;

    const result = await lgService.setGiftStatus(req.params.giftId, req.params.locationId, targetStatus, actorFromRequest(req));
    if (result.error === 'not_found') return sendIdempotent(req, res, 404, { error: 'Gift not found' });
    if (result.error) return sendIdempotent(req, res, 400, { error: result.error });

    // TASK 37 — a genuinely different outcome from "published": the Gift
    // stays draft, a real admin review request now exists instead. Kept
    // distinct from the plain-gift-object shape below rather than silently
    // returning a 200-as-published response for something that isn't.
    if (result.reviewRequested) {
      return sendIdempotent(req, res, 200, {
        status: 'pending_review',
        gift: result.gift,
        review_request: result.reviewRequest,
        already_pending: result.alreadyPending,
      });
    }

    return sendIdempotent(req, res, 200, result.gift);
  } catch (error) {
    // Idempotency Keys (Phase 2, TASK 5) — a genuinely unexpected failure
    // (not one of the handled branches above) must release the claimed
    // key rather than leave it stuck, so a retry can proceed cleanly. See
    // middleware/requireIdempotencyKey.js's releaseIdempotent doc comment.
    await releaseIdempotent(req);
    next(error);
  }
}

export const publishGift = (req, res, next) => transition(req, res, next, 'published');
export const pauseGift = (req, res, next) => transition(req, res, next, 'paused');

// ─── POST .../gifts/:giftId/duplicate ──────────────────────────────────────────

export const duplicateGift = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;

    const duplicate = await lgService.duplicateGift(req.params.giftId, req.params.locationId, actorFromRequest(req));
    if (!duplicate) return res.status(404).json({ error: 'Gift not found' });

    res.status(201).json(duplicate);
  } catch (error) {
    next(error);
  }
};

// ─── DELETE .../gifts/:giftId ───────────────────────────────────────────────
//
// Real, direct user-found gap: `resolveGiftStepTarget` (onboardingRoute.js)
// has sent a business with 2+ candidate Gifts to the Gifts list "where the
// duplicates are actually visible and deletable" since the earlier
// "Flower It" fix — but no delete capability existed anywhere. See
// `lgService.deleteGift`'s own doc comment for the real safety scope
// (draft only, zero real purchases, not the tracked onboarding Gift).

export const deleteGift = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;

    await lgService.deleteGift(req.params.giftId, req.params.locationId);
    res.status(200).json({ id: req.params.giftId });
  } catch (error) {
    next(error);
  }
};

// ─── GET /api/business/locations/:locationId/lg/dashboard ─────────────────────

export const getDashboard = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const dashboard = await lgService.getDashboard(req.params.locationId);
    res.status(200).json(dashboard);
  } catch (error) {
    next(error);
  }
};

// ─── Review-doc item 6 ("LG Card") — "Accept LG Card: Yes/No" business
// setting. Direct user decision: per-LOCATION (not per-business/partner),
// matching how redemption/payout are already resolved by location. Default
// true at the DB level (migration 165) — "all eligible LIVE businesses
// participate by default."

export const getLgCardSettings = async (req, res, next) => {
  try {
    const location = await requireOwnedLocation(req, res);
    if (!location) return;
    res.status(200).json({ accepts_lg_card: location.accepts_lg_card });
  } catch (error) {
    next(error);
  }
};

export const updateLgCardSettings = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { accepts_lg_card } = req.body;
    if (typeof accepts_lg_card !== 'boolean') {
      return res.status(400).json({ error: 'accepts_lg_card must be a boolean' });
    }
    const updated = await lgService.updateLgCardSettings(req.params.locationId, accepts_lg_card);
    res.status(200).json({ accepts_lg_card: updated.accepts_lg_card });
  } catch (error) {
    next(error);
  }
};

// ─── Pre-launch QA fix (point 7) — Gift material-change banner ────────────────
// Mirrors business.profile.controller.js's own getChangeRequest/
// dismissChangeRequestForBusiness for the Gift-side gate (giftChange.service.js).

export const getGiftChangeRequest = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const request = await getCurrentChangeRequestForLocation(req.params.locationId);
    res.status(200).json(request);
  } catch (error) {
    next(error);
  }
};

export const dismissGiftChangeRequestForBusiness = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { requestId, locationId } = req.params;
    const dismissed = await dismissGiftChangeRequest(requestId, locationId);
    if (!dismissed) return res.status(404).json({ error: 'No dismissible change request found with that id' });
    res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
};
