import { z } from 'zod';
import { MIN_GIFT_VALIDITY_DAYS } from '@/lib/constants/gifts';

/**
 * Full §6.4 validation table, enforced entirely client-side (Finding 2 —
 * see docs/KNOWN_ISSUES.md #3: the real backend's own `validateGiftForPublish`
 * is looser than this). This is the ONE place that table is encoded.
 *
 * ─── How "how permissive is a draft" was decided ───────────────────────
 * The wizard only calls the backend at the Preview step (matching the
 * mockup exactly — Details/Rules only show "Continue"; Publish/Save-as-
 * draft both live on Preview) — so by the time either button is reachable,
 * BOTH the Details and Rules step schemas below have already gated
 * "Continue" on every §6.4 field except two: image, and "available until
 * must be in the future" (both explicitly scoped to publish-time by
 * §6.4's own wording — "Image required before PUBLISH", "must be in the
 * future when PUBLISHING"). So a draft is never missing anything §6.4
 * requires in general — only those two publish-specific checks
 * (`getPublishExtraSchema` below) are skipped for Save as draft.
 *
 * ─── Clear error messages, not Zod's raw type errors ───────────────────
 * A bare `z.string().min(1)` rejects `undefined` (an untouched field) with
 * "Invalid input: expected string, received undefined" BEFORE the min(1)
 * check even runs — accurate but useless to a merchant. `requiredText`/
 * `requiredNumber` below `preprocess` undefined/null/'' into the right
 * "empty" shape for their type FIRST, so the real, human validator (and
 * its human message) is what actually fires.
 *
 * ─── i18n, business-dashboard i18n rollout ──────────────────────────────
 * Every schema below is now a `get*Schema(t)` FACTORY (was a plain
 * exported object) — the messages need the caller's live
 * `useBusinessLocalization()` `t()` to render in the merchant's own
 * locale, and a `t()` call only makes sense inside a component render, not
 * at this module's import time. Callers (the 3 gift-wizard pages, the only
 * real consumers of this file — confirmed by grep before doing this) build
 * the schema fresh from `t` on each render (cheap — these are plain Zod
 * objects, not compiled once). Validation RULES themselves (required/
 * max-length/positive/etc.) are unchanged — only how each message string is
 * sourced changed, from a hardcoded literal to `t(key, sameEnglishLiteral)`.
 */

function requiredText(t, max, requiredKey, requiredFallback, maxKey, maxFallback) {
  return z.preprocess(
    (v) => (v === undefined || v === null ? '' : v),
    z
      .string()
      .trim()
      .min(1, t(requiredKey, requiredFallback))
      .max(max, t(maxKey, maxFallback))
  );
}

function requiredNumber(t, requiredKey, requiredFallback, invalidKey, invalidFallback, positiveKey, positiveFallback, { positive = true } = {}) {
  let schema = z.number({
    error: (issue) => (issue.input === undefined ? t(requiredKey, requiredFallback) : t(invalidKey, invalidFallback)),
  });
  if (positive) schema = schema.positive(t(positiveKey, positiveFallback));
  return z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : Number(v)), schema);
}

function positiveIntOrNull(t) {
  return z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : Number(v)),
    z
      .number()
      .int(t('gifts.validation.quantityLimitWholeNumber', 'Must be a whole number'))
      .positive(t('gifts.validation.quantityLimitPositive', 'Must be greater than 0'))
      .nullable()
  );
}

const optionalText = z.preprocess((v) => v ?? '', z.string().trim().optional());


// Money fields are kept in EUROS (decimal) at the form/store layer — what
// the input actually displays, and what an Edit prefill can show back
// without a cents<->euros round-trip mismatch. Converted to integer cents
// only at the boundary, in src/lib/giftPayload.js, matching the backend's
// §6.4 "integer minor units (cents)" requirement right where the payload
// is built, not scattered across the form layer.

// ─── Value gift ─────────────────────────────────────────────────────────

export function getValueDetailsSchema(t) {
  return z.object({
    imageUrl: optionalText,
    // Auto-filled from `giftAmount` (details/page.js) and kept read-only in
    // the UI — still real schema fields (not derived at the payload boundary)
    // so an edit-prefilled or otherwise stale value still gets validated.
    name: requiredText(
      t,
      80,
      'gifts.validation.giftNameRequired',
      'Gift name is required',
      'gifts.validation.giftNameMaxLength',
      'Gift name must be 80 characters or fewer'
    ),
    shortDescription: requiredText(
      t,
      180,
      'gifts.validation.shortDescriptionRequired',
      'Short description is required',
      'gifts.validation.shortDescriptionMaxLength',
      'Short description must be 180 characters or fewer'
    ),
    // The voucher's fixed, non-editable value — one of VOUCHER_TIERS
    // (details/page.js). Direct user correction superseding the old
    // "FIXED RULE (§6.2): ONE input only" comment that used to live here:
    // `giftAmount` (value_cents) and `sellingPrice` (price_cents) are now two
    // independent numbers — a business can sell a €50 voucher for €45 — see
    // buildGiftPayload in giftPayload.js for where each lands.
    giftAmount: requiredNumber(
      t,
      'gifts.validation.giftAmountRequired',
      'Gift amount is required',
      'gifts.validation.giftAmountInvalid',
      'Gift amount must be a number',
      'gifts.validation.giftAmountPositive',
      'Gift amount must be greater than 0'
    ),
    sellingPrice: requiredNumber(
      t,
      'gifts.validation.sellingPriceRequired',
      'Selling price is required',
      'gifts.validation.sellingPriceInvalid',
      'Selling price must be a number',
      'gifts.validation.sellingPricePositive',
      'Selling price must be greater than 0'
    ),
    // UXUI pack §5/§6 — "Let customers choose the amount" (migration 172's
    // gifts.is_flexible_value). Optional, defaults false — every existing
    // Value gift (and every merchant who never picks the Flexible card)
    // keeps today's single-fixed-amount behavior unchanged.
    isFlexibleValue: z.boolean().optional().default(false),
    // Client decision 11 Nov 2026 - one Gift Credit with several amounts: the amounts (cents) the business ticks. One amount = a normal
    // fixed Gift (its own selling price); two or more = one multi-amount Gift (isFlexibleValue, one markup). details/page.js keeps
    // giftAmount/sellingPrice/isFlexibleValue in step with this list.
    enabledAmounts: z.array(z.number().int()).optional().default([]),
    // Direct project-owner redesign (migration 173) — a flexible gift's
    // real per-tier MARKUP ("write 5, €25 sells for €30"), euros here, a
    // genuinely separate field from `sellingPrice` (which stays the
    // non-flexible case's own single fixed price, untouched). Optional/
    // defaults 0 — "no markup" is a real, valid choice (every tier charges
    // its exact face value), not an unset state.
    flexibleMarkup: z.preprocess(
      (v) => (v === '' || v === undefined || v === null || Number.isNaN(Number(v)) ? 0 : Number(v)),
      z.number().min(0, t('gifts.validation.flexibleMarkupNonNegative', 'Markup cannot be negative'))
    ),
    // Additional photos beyond the one `imageUrl` above (migration 172's
    // gifts.images gallery) — the MAIN image stays its own required/
    // validated field; these are purely additive, so an empty array is a
    // genuinely valid, common state (a merchant who never adds extra
    // photos), not an error.
    extraImages: z.array(z.string()).optional().default([]),
    // #9 (1 Dec 2026): the Gift's one optional video ({ url, previewUrl }), validated by the server on upload.
    video: z.object({ url: z.string(), previewUrl: z.string().nullable().optional() }).nullable().optional(),
    // Gift Wrapped 2.0: Together eligibility (yes | no | unknown) and optional extra terms.
    togetherEligible: z.enum(['yes', 'no', 'unknown']).optional().default('unknown'),
    togetherTermsNl: z.string().max(500).optional().default(''),
    togetherTermsEn: z.string().max(500).optional().default(''),
  });
}

export function getValueRulesSchema(t) {
  return z.object({
    validityDays: requiredNumber(
      t,
      'gifts.validation.validityDaysRequired',
      'Valid for is required',
      'gifts.validation.validityDaysInvalid',
      'Valid for must be a number',
      'gifts.validation.validityDaysPositive',
      'Valid for must be greater than 0'
    ).refine((days) => days >= MIN_GIFT_VALIDITY_DAYS, t('w05.validation.validity', 'A Gift must be valid for at least 24 months from issue / purchase.')),
    quantityLimit: positiveIntOrNull(t),
    endDate: optionalText,
    terms: optionalText,
    conditions: z.array(z.string()).optional(),
  });
}

// ─── Offer gift ─────────────────────────────────────────────────────────

/**
 * `legacyOffer`: an Offer already published before Voucher Strategy 1.0 has no t.w.v. It keeps working, so editing one must not force a
 * value in; any value that is entered is still checked.
 */
export function getOfferDetailsSchema(t, { legacyOffer = false } = {}) {
  return z.object({
    imageUrl: optionalText,
    name: requiredText(
      t,
      80,
      'gifts.validation.giftNameRequired',
      'Gift name is required',
      'gifts.validation.giftNameMaxLength',
      'Gift name must be 80 characters or fewer'
    ),
    shortDescription: requiredText(
      t,
      180,
      'gifts.validation.shortDescriptionRequired',
      'Short description is required',
      'gifts.validation.shortDescriptionMaxLength',
      'Short description must be 180 characters or fewer'
    ),
    // #33 (25 Nov 2026): the old free-text "What is included" was required but never saved anywhere; the ordered `inclusions` list below
    // is the one place for it (shown on the Gift page in this order).
    menuPhotoId: z.string().uuid().nullable().optional(),
    sellingPrice: requiredNumber(
      t,
      'gifts.validation.sellingPriceRequired',
      'Selling price is required',
      'gifts.validation.sellingPriceInvalid',
      'Selling price must be a number',
      'gifts.validation.sellingPricePositive',
      'Selling price must be greater than 0'
    ),
    // Voucher Strategy 1.0: the verifiable t.w.v. Same bar as the server (business.lg.service.js): a positive amount, not below the selling price.
    referenceValue: legacyOffer
      ? z.preprocess((v) => (v === '' || v === undefined || v === null ? undefined : Number(v)), z.number().positive(t('w05.offer.reference_required', 'Enter the reference value of this offer.')).optional())
      : requiredNumber(
          t,
          'w05.offer.reference_required',
          'Enter the reference value of this offer.',
          'w05.offer.reference_required',
          'Enter the reference value of this offer.',
          'w05.offer.reference_required',
          'Enter the reference value of this offer.'
        ),
    // UXUI pack §5 — structured "What's included" icon list (migration
    // 172's gifts.inclusions), ADDITIVE to `whatIsIncluded` above (the
    // existing free-text field stays required/unchanged — this is a new,
    // optional, separate structured list, not a replacement).
    inclusions: z.array(z.string()).optional().default([]).transform((rows) => rows.map((r) => r.trim()).filter(Boolean)),
    // 26 Nov 2026: "Toon waarde op de cadeaubon" (optional, unchecked by default)
    showValueOnVoucher: z.boolean().optional().default(false),
    extraImages: z.array(z.string()).optional().default([]),
    // #9 (1 Dec 2026): the Gift's one optional video ({ url, previewUrl }), validated by the server on upload.
    video: z.object({ url: z.string(), previewUrl: z.string().nullable().optional() }).nullable().optional(),
    // Gift Wrapped 2.0: Together eligibility (yes | no | unknown) and optional extra terms.
    togetherEligible: z.enum(['yes', 'no', 'unknown']).optional().default('unknown'),
    togetherTermsNl: z.string().max(500).optional().default(''),
    togetherTermsEn: z.string().max(500).optional().default(''),
    // Home Delivery (migration 227): per-Gift switch, allergens and the delivery-promise acknowledgement.
    deliveryEnabled: z.boolean().optional().default(false),
    allergensNl: z.string().max(500).optional().default(''),
    allergensEn: z.string().max(500).optional().default(''),
    deliveryAck: z.boolean().optional().default(false),
  }).superRefine((data, ctx) => {
    if (data.deliveryEnabled && !data.deliveryAck) {
      ctx.addIssue({ code: 'custom', path: ['deliveryAck'], message: t('delivery.gift.ackRequired', 'Confirm the delivery promise to continue.') });
    }
    if (data.referenceValue != null && data.sellingPrice != null && data.referenceValue < data.sellingPrice) {
      ctx.addIssue({ code: 'custom', path: ['referenceValue'], message: t('w05.offer.reference_below_price', 'The reference value cannot be lower than the selling price.') });
    }
  });
}

export function getOfferRulesSchema(t) {
  return z.object({
    validityDays: requiredNumber(
      t,
      'gifts.validation.validityDaysRequired',
      'Valid for is required',
      'gifts.validation.validityDaysInvalid',
      'Valid for must be a number',
      'gifts.validation.validityDaysPositive',
      'Valid for must be greater than 0'
    ).refine((days) => days >= MIN_GIFT_VALIDITY_DAYS, t('w05.validation.validity', 'A Gift must be valid for at least 24 months from issue / purchase.')),
    // "For N people" / "Reservation required" — no backend column exists
    // for either (docs/KNOWN_ISSUES.md #4); collected here regardless
    // since §6.3 requires them, composed into offer_conditions_* by
    // src/lib/offerDetails.js when building the API payload.
    peopleCount: requiredNumber(
      t,
      'gifts.validation.peopleCountRequired',
      'Number of people is required',
      'gifts.validation.peopleCountInvalid',
      'Number of people must be a number',
      'gifts.validation.peopleCountPositive',
      'Number of people must be greater than 0'
    ),
    reservationRequired: z.boolean(),
    quantityLimit: positiveIntOrNull(t), // "Maximum sales"
    endDate: optionalText,
    terms: optionalText,
    conditions: z.array(z.string()).optional(),
  });
}

// ─── Publish-only extra checks (§6.4: image + future availability) ──────

export function getPublishExtraSchema(t) {
  return z.object({
    imageUrl: requiredText(
      t,
      2048,
      'gifts.validation.imageRequired',
      'An image is required',
      'gifts.validation.imageMaxLength',
      'An image must be 2048 characters or fewer'
    ),
    endDate: optionalText.refine((v) => !v || new Date(v) > new Date(), {
      message: t('gifts.validation.endDateFuture', '"Available until" must be in the future'),
    }),
  });
}
