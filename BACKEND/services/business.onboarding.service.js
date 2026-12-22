/**
 * services/business.onboarding.service.js
 *
 * TASK 35 (Phase 8, Part C) — `draft`/`changes_required` -> `in_review`.
 * See the Phase 8 onboarding design notes for the full state machine this fits
 * into (TASK 36-38 build the rest of it on top of this schema).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_STATUS, GIFT_TYPE, KVK_NUMBER_PATTERN, MIN_GIFT_VALIDITY_DAYS, validateGiftForPublish } from '../constants/localgifts.js';
import { validateReferenceValue } from '../constants/voucher.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { notifyOnboardingEvent } from './onboardingNotifications.service.js';
import { isValidIban } from '../lib/iban.js';

/**
 * Real, deliberate gate bypass used by requireBusinessCapability and
 * requireActiveSubscription (both middleware/) — a business still
 * completing onboarding (anything other than 'live') must be able to
 * create its required first Gift before any admin has explicitly granted
 * the Gifts capability, and before it has ever had a chance to select a
 * paid plan (payment is deliberately not exposed until
 * 'approved_awaiting_payment', TASK 38's own gate). This does NOT
 * auto-grant the Gifts capability permanently — constants/
 * businessCapabilities.js's own established principle ("nothing is
 * auto-granted... capabilities should remain configurable") stays intact
 * for a LIVE business; this only bypasses the check while onboarding is
 * still in progress, exactly the same real gap that also blocks the
 * subscription check.
 *
 * ⚠️ Real, disclosed gap this bypass exposes, not fixed here (out of this
 * task's explicit scope — TASK 36/38's job): nothing in TASK 35-38's
 * current design ever explicitly enables `business_capabilities.gifts`
 * for a business once it reaches 'live' — an admin approving via TASK 36
 * or the TASK 38 payment webhook would need to also flip that capability
 * on, or this same "not live yet" bypass would need to keep applying
 * (which would defeat the capability system's own purpose). Flagged in
 * this task's completion report and `docs/KNOWN_ISSUES.md`.
 *
 * ⚠️ Manager-verification fix (2026-09-07): this originally bypassed for
 * ANY `onboarding_status !== 'live'` — which also covered `in_review`,
 * `approved_awaiting_payment`, and `rejected`. That's a real, more serious
 * gap than the capability one above: a business still awaiting admin
 * review, or one an admin already REJECTED, could still call the real
 * `.../publish` endpoint and get a Gift live on public Discover, fully
 * bypassing the review pipeline this whole phase exists to build —
 * confirmed live (a real `in_review` test partner's onboarding Gift
 * published successfully before this fix). Narrowed to the two statuses
 * that actually need it — `draft`/`changes_required`, the exact two
 * AuthGuard.jsx itself still grants real dashboard access to (see
 * OnboardingBanner.jsx) — matching intent precisely instead of "anything
 * short of live."
 *
 * @param {string} partnerId
 * @returns {Promise<boolean>}
 */
export async function isOnboardingInProgress(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', partnerId)
    .maybeSingle();
  if (error) throw error;
  return !!data && (data.onboarding_status === 'draft' || data.onboarding_status === 'changes_required');
}

/**
 * The "location profile is reasonably complete" bar (brief's own wording),
 * modeled on validateGiftForPublish's own style (simple, ordered null-field
 * checks returning the first failure) rather than a new validation
 * framework. Deliberately narrower than the admin app's full
 * locationSchema (main_category_id/primary_label_id/city_id — an
 * admin-curated taxonomy this lightweight self-registration flow never
 * asks a new merchant to navigate) — just the fields THIS flow's own
 * signup form (name/category/address/phone) plus Part C's own "complete
 * your profile" step (description_nl/description_en, via the EXISTING
 * `PATCH /business/locations/:id/profile` endpoint) are expected to fill.
 *
 * @param {object} location
 * @returns {string|null} the first validation failure, or null if complete
 */
export function validateLocationForOnboarding(location) {
  // Direct user bug fix — these used to be raw field-name-shaped strings
  // ("A Dutch description is required") straight from an early debugging
  // pass, surfaced verbatim in OnboardingBanner.jsx's error text with no
  // context — genuinely confusing ("what does that even mean") for a
  // merchant who has no idea this maps to a specific field on their own
  // Profile page. Reworded to say what to do and where, matching the tone
  // of every other user-facing error string in this codebase. The
  // Dutch-description requirement itself is intentional, not new — this
  // app is bilingual NL/EN (see the profile page's own two description
  // fields) — only the WORDING was the bug, not the rule.
  if (!location.name || !location.name.trim()) return 'Add your business name in your profile before submitting.';
  // Client message (LG_20 section 2): the business no longer picks a category; Admin chooses one per Gift during review.
  if (!location.kvk_number || !KVK_NUMBER_PATTERN.test(location.kvk_number)) return 'Add your 8-digit KVK number in your business details before submitting.';
  if (!location.description_en || !location.description_en.trim()) return 'Add an English description of your business in your profile before submitting.';
  if (!location.description_nl || !location.description_nl.trim()) return 'Add a Dutch description of your business in your profile before submitting.';
  if (!location.address || !location.address.trim()) return 'Add your business address in your profile before submitting.';
  return null;
}

// ─── Onboarding State Machine Rework (Tracks 03+04, TASK 1) ────────────────
// Material-field lock: from 'approved_awaiting_payment' through
// 'paid_awaiting_activation' (Owner decision, CURRENT_TASK_PROMPT.md — these
// fields are LOCKED, not auto-invalidated, once approved, so the exact
// business/Gift an admin approved is the exact one that goes live).
// Non-material fields (phone, website, description copy, images, etc.) stay
// editable throughout. Field lists below are the REAL editable-field lists
// these two services already enforce (services/business.profile.service.js:
// PROFILE_EDITABLE_FIELDS, services/business.lg.service.js:EDITABLE_FIELDS),
// narrowed to the brief's own named categories (name, address, KvK,
// category, price/value, validity, terms) — investigated directly rather
// than assumed. `kvk_number` (migration 201) joined this list with the client's
// KVK field: a material, Admin-reviewed value, staged for review once live.
export const LOCKED_ONBOARDING_STATUSES = ['approved_awaiting_payment', 'paid_awaiting_activation'];

export const MATERIAL_LOCATION_FIELDS = ['name', 'kvk_number', 'category', 'main_category_id', 'address', 'city_id', 'coordinates'];
export const MATERIAL_GIFT_FIELDS = ['category', 'price_cents', 'value_cents', 'reference_value_cents', 'offer_conditions_nl', 'offer_conditions_en', 'validity_days', 'end_date'];

// What Confirm Go Live and the Admin "changed since submission" view compare against the submitted snapshot. Category is left out on
// purpose: the business no longer supplies one, so the snapshot holds only a placeholder, and Admin chooses the real category DURING
// review (setGiftClassification rewrites gifts.category and fills the location's category). Comparing it would turn every correct
// classification into a revision_mismatch that blocks go-live.
// Same for the t.w.v.: Admin verifies it during review and may correct it, which must not read as a change by the business.
const ADMIN_OWNED_FIELDS = ['category', 'main_category_id', 'reference_value_cents'];
export const REVIEW_LOCATION_FIELDS = MATERIAL_LOCATION_FIELDS.filter((f) => !ADMIN_OWNED_FIELDS.includes(f));
export const REVIEW_GIFT_FIELDS = MATERIAL_GIFT_FIELDS.filter((f) => !ADMIN_OWNED_FIELDS.includes(f));

// Client rule: approved business details stay unchanged on the live platform until Admin accepts. These go to location_profile_change_requests
// and gift_change_requests once live (W05: approved edits cannot bypass review). Deliberately separate from MATERIAL_*, which also drive the
// pre-live lock and the Confirm Go Live snapshot comparison: widening those would block go-live over a description edit.
//
// Every location field a business can write except `active` (going offline is operational). `timezone` is not here: it is a technical
// setting, also editable under Preferences, with no customer-facing text of its own.
// A4 decision, see docs/KNOWN_ISSUES.md #68: weekly hours and gallery are reviewed; dated exceptions (location_special_dates) and Photo Menu
// are not. Removing a key here is all it takes to make that field instant again.
export const REVIEWED_LOCATION_FIELDS = [
  ...MATERIAL_LOCATION_FIELDS,
  'description_nl', 'description_en', 'why_selected_intro_nl', 'why_selected_intro_en',
  'website', 'contact', 'social_links',
  'opening_hours', 'weekly_hours', 'images', 'image_meta',
  'cuisine_tags', 'place_type', 'meal_times', 'store_type', 'product_tags', 'features', 'experience_type', 'suitable_for', 'indoor_outdoor', 'service_location',
];
// Instant on purpose: quantity_limit (stock) and sort_order (a business's own ordering); together_* (their own Admin verification, reset on
// any change). category_label_id moves with category, and image_url with images.
export const REVIEWED_GIFT_FIELDS = [
  ...MATERIAL_GIFT_FIELDS,
  'category_label_id', 'type', 'title_nl', 'title_en', 'description_nl', 'description_en',
  'image_url', 'images', 'inclusions', 'is_flexible_value', 'flexible_markup_cents', 'enabled_value_cents',
  'delivery_enabled', 'allergens_nl', 'allergens_en', // Home Delivery (migration 227)
  'usage_options', // #34 / #40 (migration 237): customer-visible, so a live change goes through review like the rest
  'menu_photo_id', // Gift Page V2 (migration 240): the Menu & Prijzen reference is customer-visible too
  'show_value_on_voucher', // migration 242: whether the purchaser's voucher prints the t.w.v. (customer-visible)
  'video_url', // #9 (migration 259): the Gift's optional video is customer-visible media, reviewed like the photos
  'usage_contact', 'usage_instructions_nl', 'usage_instructions_en', // Gebruik & Contact V2.6 (migration 271): shown in the customer's usage guide
];

/**
 * Pure check — which of `materialFields` does `body` actually attempt to
 * change? Used by both the location-profile and Gift update guards below so
 * neither has to re-derive "which keys does this request body touch."
 *
 * @param {object} body
 * @param {string[]} materialFields
 * @returns {string[]} the locked field names this body attempts to write to
 */
export function lockedFieldsAttempted(body, materialFields) {
  return materialFields.filter((key) => body[key] !== undefined);
}

/**
 * Throws a `field_locked` error (409) if `body` attempts to write any
 * material field while `onboardingStatus` is in the locked range. Callers
 * pass the FIELD LIST relevant to what they're updating (location vs. Gift)
 * — this function itself has no opinion on which entity is being edited.
 *
 * @param {string|null|undefined} onboardingStatus
 * @param {object} body
 * @param {string[]} materialFields
 * @throws {Error} `.code = 'field_locked'`, `.status = 409`, `.fields = string[]`
 */
export function assertFieldsNotLocked(onboardingStatus, body, materialFields) {
  if (!LOCKED_ONBOARDING_STATUSES.includes(onboardingStatus)) return;
  const locked = lockedFieldsAttempted(body, materialFields);
  if (locked.length === 0) return;
  const err = new Error(`These fields are locked while your application is ${onboardingStatus === 'paid_awaiting_activation' ? 'awaiting activation' : 'awaiting payment'}: ${locked.join(', ')}`);
  err.code = 'field_locked';
  err.status = 409;
  err.fields = locked;
  throw err;
}

/**
 * A real read of the current business/location/Gift shape, for
 * `partner_onboarding_reviews.snapshot` — what Confirm Go Live's
 * `approvedRevisionMatchesCurrentData` guard diffs the CURRENT data against.
 * Deliberately only the fields that guard (and the material-field lock
 * above) actually cares about, not a full-table dump — same "narrow, not a
 * new framework" posture validateLocationForOnboarding above already takes.
 */
export async function buildOnboardingSnapshot(partnerId, location, gift) {
  return {
    partner_id: partnerId,
    location: {
      id: location.id,
      name: location.name,
      kvk_number: location.kvk_number ?? null,
      category: location.category,
      main_category_id: location.main_category_id ?? null,
      address: location.address,
      city_id: location.city_id ?? null,
      coordinates: location.coordinates ?? null,
    },
    gift: {
      id: gift.id,
      category: gift.category,
      price_cents: gift.price_cents,
      value_cents: gift.value_cents,
      reference_value_cents: gift.reference_value_cents ?? null,
      offer_conditions_nl: gift.offer_conditions_nl ?? null,
      offer_conditions_en: gift.offer_conditions_en ?? null,
      validity_days: gift.validity_days ?? null,
      end_date: gift.end_date ?? null,
    },
  };
}

/**
 * Onboarding Journey UX Refresh (2026-09-17) — the SAME real checks
 * `submitForReview` below already enforces server-side, exposed as a
 * read-only readiness check instead of a throw-on-first-failure gate. The
 * new forced, sequential onboarding wizard needs to know, PER STEP,
 * whether "Business details" and "Create first Gift" are each genuinely
 * complete — not just re-derive a guess client-side (this project's own
 * `validateLocationForOnboarding` 5-field mirror in profile/page.js already
 * shows the risk of two copies of this logic drifting apart). Refactored
 * `submitForReview` to call this too, rather than keep two copies of the
 * same location/gift lookup.
 *
 * Critical Blocker #2 ("Bank/payout details are missing from Business
 * Onboarding") addition, 2026-09-28: payout readiness (account holder name
 * + a real, checksum-valid IBAN — see lib/iban.js) is now a THIRD real step
 * this same function answers, captured before the business can submit for
 * review at all (Business details → First Gift → Payout details, then
 * Review) rather than only being asked for later, after admin approval —
 * this used to be the ONLY gap letting a business reach the final "Confirm
 * Go Live" stage without ever having provided payout details, per the
 * brief's own reported problem. Computed here (not a second, separately-
 * maintained check in business.controller.js#getSession) for the same
 * "one source of truth" reason business/Gift readiness already is.
 *
 * @param {string} partnerId
 * @returns {Promise<{locationComplete: boolean, locationIssue: string|null, location: object|null, hasGift: boolean, giftCount: number, giftComplete: boolean, giftIssue: string|null, gift: object|null, payoutComplete: boolean, payoutIssue: string|null, payoutVerificationStatus: string}>}
 */
export async function getOnboardingReadiness(partnerId) {
  const [{ data: locations, error: locErr }, { data: payoutRow, error: payoutErr }] = await Promise.all([
    supabaseAdmin.from('locations').select('*').eq('partner_id', partnerId),
    supabaseAdmin
      .from('partner_payout_details')
      .select('account_holder_name, iban, bank_name, verification_status')
      .eq('partner_id', partnerId)
      .maybeSingle(),
  ]);
  if (locErr) throw locErr;
  if (payoutErr) throw payoutErr;

  const payoutIssue = !payoutRow || !payoutRow.account_holder_name?.trim()
    ? 'Add your payout account holder name before submitting.'
    : !payoutRow.iban || !isValidIban(payoutRow.iban)
      ? 'Add a valid IBAN before submitting.'
      : !payoutRow.bank_name?.trim()
        ? 'Add your bank name before submitting.'
        : null;
  const payoutComplete = !payoutIssue;
  const payoutVerificationStatus = payoutRow?.verification_status ?? 'missing';

  const location = locations?.[0] ?? null;
  const locationIssue = location ? validateLocationForOnboarding(location) : 'No business location found for this account.';
  const locationComplete = !locationIssue;

  if (!location) {
    return {
      locationComplete: false, locationIssue, location: null,
      hasGift: false, giftCount: 0, giftComplete: false, giftIssue: null, gift: null,
      payoutComplete, payoutIssue, payoutVerificationStatus,
    };
  }

  const { data: candidateGifts, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('location_id', location.id)
    .in('status', [GIFT_STATUS.DRAFT, GIFT_STATUS.PUBLISHED, GIFT_STATUS.PAUSED]);
  if (giftErr) throw giftErr;

  const giftCount = candidateGifts?.length ?? 0;
  const hasGift = giftCount === 1;
  // Zero or multiple candidate Gifts is reported the same way `no_gift`/
  // `multiple_gifts` already are at Submit time — not "complete" either
  // way, since a real single-Gift readiness answer isn't well-defined for
  // 0 or 2+ rows.
  //
  // Real bug fix, found live ("Flower It" ended up with 7 draft Gifts):
  // the frontend used to treat "not exactly 1 candidate" as one single
  // case — "no gift yet, start fresh" — and routed a business back into a
  // BLANK create form every time, even when the real problem was the
  // OPPOSITE (2+ duplicates already existing, from repeated earlier
  // redirects doing exactly this). Every such redirect silently created
  // ANOTHER duplicate. `giftCount` (not just the boolean `hasGift`) lets
  // the frontend tell "zero — go create one" apart from "more than
  // one — go to the Gifts list and delete the extras," instead of
  // collapsing both into the same blank-form dead end.
  const gift = hasGift ? candidateGifts[0] : null;
  const giftIssue = giftCount === 0
    ? 'Create a Gift before submitting for review.'
    : giftCount > 1
      ? 'Only one Gift can be submitted with your application — delete the extra one(s) first.'
      : validateGiftForPublish(gift) ?? validateGiftValidity(gift) ?? validateOfferReferenceValue(gift);
  const giftComplete = hasGift && !giftIssue;

  return {
    locationComplete, locationIssue, location,
    hasGift, giftCount, giftComplete, giftIssue, gift,
    payoutComplete, payoutIssue, payoutVerificationStatus,
  };
}

/**
 * POST /business/onboarding/submit — flips 'draft'/'changes_required' ->
 * 'in_review'. Validates:
 *   1. Exactly one location exists for this partner (always true post-
 *      registration — one location is created at signup, none are ever
 *      added/removed by anything built in TASK 35 — checked anyway rather
 *      than assumed).
 *   2. That location's profile is reasonably complete (see
 *      validateLocationForOnboarding above).
 *   3. Exactly one 'draft' Gift exists for this partner (zero or more than
 *      one is rejected with a clear error — "one Gift reviewed together
 *      with the business" per TASK 37's own split-review design).
 *   4. That Gift passes the EXISTING validateGiftForPublish bar (reused,
 *      not reinvented) — "gift missing required fields" per the brief.
 *
 * Onboarding State Machine Rework (Tracks 03+04, TASK 1) addition: on
 * success, also inserts a `partner_onboarding_reviews` row (revision =
 * previous max + 1 for this partner) capturing the submitted snapshot, and
 * writes an ONBOARDING_SUBMITTED audit_events row.
 *
 * @param {string} partnerId
 * @param {{ actorId: string, actorType: string }} [actor] - the submitting
 *   business user, for the audit trail (controllers/business.onboarding.
 *   controller.js passes req.partner.profileId + the role-derived actor
 *   type). Optional only so nothing else calling this without an actor
 *   today breaks; a missing actor just skips the audit write, same
 *   "caller bug, logged loudly, never thrown" posture audit.service.js
 *   already has for a missing actorId.
 * @throws {Error} with `.code` in ('no_location','location_incomplete','no_gift','multiple_gifts','gift_incomplete') and `.status = 400`
 */
export async function submitForReview(partnerId, actor) {
  const { data: partnerRow, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partnerRow || !['draft', 'changes_required'].includes(partnerRow.onboarding_status)) {
    throw makeError('invalid_status', 'Your application cannot be submitted for review from its current status.');
  }

  // Onboarding Journey UX Refresh (2026-09-17) — reuses the SAME readiness
  // check the new forced wizard steps now poll via GET /api/business/me,
  // rather than keeping a second copy of this exact location/gift lookup.
  // Error codes/messages below are unchanged from before this refactor
  // (`no_location`/`location_incomplete`/`no_gift`/`multiple_gifts`/
  // `gift_incomplete`) — OnboardingBanner.jsx's own error-code-to-CTA
  // mapping still matches.
  const readiness = await getOnboardingReadiness(partnerId);
  if (!readiness.location) {
    throw makeError('no_location', readiness.locationIssue);
  }
  if (!readiness.locationComplete) {
    throw makeError('location_incomplete', readiness.locationIssue);
  }
  if (!readiness.hasGift) {
    throw makeError(readiness.giftIssue?.startsWith('Only one') ? 'multiple_gifts' : 'no_gift', readiness.giftIssue);
  }
  if (!readiness.giftComplete) {
    throw makeError('gift_incomplete', readiness.giftIssue);
  }
  // Critical Blocker #2 ("Bank/payout details are missing from Business
  // Onboarding") — RE-REVERTED, 2026-09-28: an earlier pass required payout
  // details as part of this initial submission, alongside Business details
  // + First Gift. The client's own real required order (confirmed directly
  // by the project owner after re-checking) is: Business + first Gift
  // approved BY ADMIN first, only THEN payout details, THEN plan payment —
  // matching the brief's own literal sequence ("Approved → Plan → Step 1:
  // Payout details → Step 2: Plan payment"). Payout completeness is
  // deliberately NOT gated here; it's gated later, at
  // 'approved_awaiting_payment' (onboardingRoute.js's own forced redirect)
  // and at Confirm Go Live (admin.partners.service.js's Guard 7). Readiness
  // still computes `payoutComplete`/`payoutIssue` above (getOnboardingReadiness)
  // since GET /api/business/me and the later-stage gates still need it.

  const { location, gift } = readiness;

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('partners')
    .update({
      onboarding_status: 'in_review',
      submitted_at: new Date().toISOString(),
      onboarding_gift_id: gift.id,
      changes_requested_note: null,
    })
    .eq('id', partnerId)
    .select('onboarding_status, submitted_at, onboarding_gift_id')
    .single();
  if (updateErr) throw updateErr;

  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — the immutable
  // submission snapshot. Plain max+1 revision numbering (see this file's own
  // module-header note on why); the UNIQUE(partner_id, revision) constraint
  // (migration 142) is the real safety net against a concurrent-submission
  // race computing the same "next" revision twice.
  const { data: priorReviews, error: priorReviewsErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('revision')
    .eq('partner_id', partnerId)
    .order('revision', { ascending: false })
    .limit(1);
  if (priorReviewsErr) throw priorReviewsErr;
  const revision = (priorReviews?.[0]?.revision ?? 0) + 1;

  const snapshot = await buildOnboardingSnapshot(partnerId, location, gift);

  const { data: reviewRow, error: reviewErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .insert({
      partner_id: partnerId,
      revision,
      review_target: 'business_and_first_gift',
      snapshot,
      status: 'in_review',
    })
    .select('id')
    .single();
  if (reviewErr) throw reviewErr;

  if (actor?.actorId) {
    await logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.ONBOARDING,
      entityId: reviewRow.id,
      action: AUDIT_ACTION.ONBOARDING_SUBMITTED,
      actorId: actor.actorId,
      actorType: actor.actorType,
      metadata: { previousStatus: partnerRow.onboarding_status, newStatus: 'in_review', reviewRevision: revision },
    });
  }

  // Track 03, TASK 2 — notification 1/6. Fire-and-forget, never throws (see
  // that service's own doc comment); a notification failure must not
  // prevent the real, already-committed status transition above.
  await notifyOnboardingEvent(partnerId, 'submitted', { revision });

  return updated;
}

// A draft saved before the 24-month rule can still hold a shorter period; it must not reach review that way.
function validateGiftValidity(gift) {
  return gift.validity_days != null && gift.validity_days < MIN_GIFT_VALIDITY_DAYS
    ? 'A Gift must be valid for at least 24 months from issue / purchase.'
    : null;
}

// Voucher 1.0: a first Offer goes to review with a t.w.v., for Admin to verify. It must be missing nowhere past this point.
function validateOfferReferenceValue(gift) {
  return gift.type === GIFT_TYPE.OFFER ? validateReferenceValue(gift.reference_value_cents, gift.price_cents) : null;
}

function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  err.status = 400;
  return err;
}
