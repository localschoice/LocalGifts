import { GIFT_TYPE } from '@/lib/constants/gifts';
import { composeOfferConditions, parseOfferConditions, reservationStatus } from '@/lib/offerDetails';
import { contactFor, contactMethodsOf, normalizeMethods } from '@/lib/usage/rules';

/**
 * Gebruik & Contact V2.6: "Is vooraf contact nodig?" replaces the old reservation question. "Ja, vooraf reserveren of bestellen" for a
 * selected In de zaak / Afhalen means a reservation is required, so the Surprise's "Reservation required." line in its conditions keeps
 * working for every existing reader. A Gift without such a method (or without the new answer) keeps its own saved reservation flag.
 */
export function reservationFromUsage(rules = {}) {
  const methods = normalizeMethods(rules.usageOptions);
  const cms = contactMethodsOf(methods);
  if (rules.usageContact === undefined || !cms.length) return !!rules.reservationRequired;
  return cms.some((m) => rules.usageContact?.[m] === 'required');
}

/**
 * Maps the wizard's { type, details, rules } store shape to the real
 * backend payload (BACKEND/API_DOCS_LG.md §9's POST/PATCH body).
 *
 * Locale decision: the backend requires BOTH `title_nl`/`title_en` (and
 * `description_nl`/`description_en`) — but neither the spec's §6.2/§6.3
 * tables nor the mockup show a language switcher anywhere in the wizard,
 * just one "Gift name"/"Short description" input each. Resolved: mirror
 * the single merchant-entered value into both locale fields. A merchant
 * managing a Dutch-market business types Dutch, gets Dutch in both slots;
 * this is a real limitation (no true bilingual authoring in this wizard)
 * but matches what the UI actually collects — not a guess dressed up as
 * a translation.
 */
export function buildGiftPayload({ type, details, rules }) {
  // UXUI pack §5 — the real `images` gallery (migration 172): the one
  // required `imageUrl` field stays images[0] (business.lg.service.js's
  // own pickEditable() keeps image_url in sync from this same array
  // server-side too), `extraImages` (optional, additive) fill the rest.
  // Deduped/filtered so a blank extra-photo slot never becomes a stray
  // empty string in the stored array.
  const images = [details.imageUrl, ...(details.extraImages ?? [])].filter(Boolean);

  const base = {
    type,
    title_nl: details.name,
    title_en: details.name,
    description_nl: details.shortDescription,
    description_en: details.shortDescription,
    validity_days: rules.validityDays,
    end_date: rules.endDate || null,
    quantity_limit: rules.quantityLimit || null,
    image_url: details.imageUrl || null,
    images,
    // Gift Wrapped 2.0: Together eligibility (the buyer can only use Together when this is 'yes').
    together_eligible: details.togetherEligible ?? 'unknown',
    together_terms_nl: details.togetherEligible === 'yes' ? (details.togetherTermsNl || null) : null,
    together_terms_en: details.togetherEligible === 'yes' ? (details.togetherTermsEn || null) : null,
    // #34 / #40: "Waar te gebruiken?" per Gift (omitted = keep what is saved, e.g. a Gift edited before this existed)
    ...(Array.isArray(rules.usageOptions) ? { usage_options: rules.usageOptions.length ? rules.usageOptions : null } : {}),
    // Gebruik & Contact V2.6 (migration 271): only the selected methods' contact rules, the optional instructions, and the provisional flag
    // (a draft prefilled from the first Gift before the defaults were confirmed). Omitted = keep what is saved.
    ...(rules.usageContact !== undefined ? { usage_contact: contactFor(normalizeMethods(rules.usageOptions), rules.usageContact) } : {}),
    ...(rules.usageInstructionsNl !== undefined ? { usage_instructions_nl: (rules.usageInstructionsNl ?? '').trim() || null } : {}),
    ...(rules.usageInstructionsEn !== undefined ? { usage_instructions_en: (rules.usageInstructionsEn ?? '').trim() || null } : {}),
    ...(rules.usageProvisional !== undefined ? { usage_provisional: rules.usageProvisional === true } : {}),
    // Gift Page V2 (migration 240): optional Menu & Prijzen reference (Step 1). Omitted = keep what is saved; null/'' = no preference.
    ...(details.menuPhotoId !== undefined ? { menu_photo_id: details.menuPhotoId || null } : {}),
    // #9 (migration 259): the Gift's optional video. Omitted = keep what is saved; null = remove it.
    ...(details.video !== undefined ? { video_url: details.video?.url ?? null } : {}),
  };

  if (type === GIFT_TYPE.VALUE) {
    // Direct user correction, superseding the old "FIXED RULE (§6.2): ONE
    // input only" behavior: the voucher's VALUE (giftAmount, one of
    // VOUCHER_TIERS — details/page.js) and its SELLING price are now two
    // independent numbers, e.g. sell a €50 voucher for €45. Rounded to
    // integer cents here, at the API boundary — the form/store keep euros.
    return {
      ...base,
      price_cents: Math.round(details.sellingPrice * 100),
      value_cents: Math.round(details.giftAmount * 100),
      offer_conditions_nl: rules.terms || null,
      offer_conditions_en: rules.terms || null,
      // UXUI pack §5/§6 — "Let customers choose the amount" (migration
      // 172). `giftAmount`/`sellingPrice` above stay set to the lowest
      // tier (details/page.js's own Flexible-card handler) — for a
      // flexible gift that becomes the "From €X" display base, never the
      // actual charge. Migration 173 — the real per-tier markup added on
      // top of every tile's face value server-side
      // (resolveGiftChargeAmountCents), rounded to cents at this same
      // API boundary.
      is_flexible_value: !!details.isFlexibleValue,
      flexible_markup_cents: details.isFlexibleValue ? Math.round((details.flexibleMarkup || 0) * 100) : 0,
      // Client decision 11 Nov 2026: the amounts a multi-amount Gift Credit offers (the backend derives value/price from the lowest one).
      // A one-amount Gift stays a normal fixed Gift (null).
      enabled_value_cents: details.isFlexibleValue && (details.enabledAmounts?.length ?? 0) > 0 ? [...details.enabledAmounts].sort((a, b) => a - b) : null,
    };
  }

  // Offer — see docs/KNOWN_ISSUES.md #4 for why peopleCount/
  // reservationRequired end up composed into offer_conditions instead of
  // their own columns.
  const conditions = composeOfferConditions(rules.terms, {
    peopleCount: rules.peopleCount,
    reservationRequired: reservationFromUsage(rules),
  });
  return {
    ...base,
    price_cents: Math.round(details.sellingPrice * 100),
    value_cents: null,
    // Voucher Strategy 1.0: the t.w.v. the business states; only Admin can mark it verified. Never derived from the selling price.
    reference_value_cents: details.referenceValue ? Math.round(details.referenceValue * 100) : null,
    // 26 Nov 2026 (migration 242): "Toon waarde op de cadeaubon", off by default; the server prints it for the purchaser only.
    show_value_on_voucher: !!details.showValueOnVoucher,
    offer_conditions_nl: conditions,
    offer_conditions_en: conditions,
    // UXUI pack §5 — structured "What's included" icon list (migration
    // 172), additive to the existing free-text `conditions` above.
    inclusions: details.inclusions ?? [],
    // Home Delivery (migration 227): Offer only.
    delivery_enabled: !!details.deliveryEnabled,
    allergens_nl: details.allergensNl || null,
    allergens_en: details.allergensEn || null,
    ...(details.deliveryEnabled && details.deliveryAck ? { delivery_ack: true } : {}),
  };
}

/**
 * Task 1 (18 Nov 2026) "Concept opslaan": the same payload as above, built from whatever the merchant has filled in so far. Numbers not
 * entered yet (NaN) are left out, so saving an early step never overwrites a value saved before; an Offer's conditions are only written
 * once its rules (people count) exist. The server stores it as a draft and never publishes it (`save_as_draft`).
 */
const DRAFT_POSITIVE_FIELDS = ['price_cents', 'value_cents', 'reference_value_cents', 'quantity_limit', 'validity_days'];

export function buildDraftPayload({ type, details = {}, rules = {} }) {
  const full = buildGiftPayload({ type, details: details ?? {}, rules: rules ?? {} });
  const out = {};
  for (const [key, value] of Object.entries(full)) {
    if (value === undefined) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    // An empty number field arrives as 0 (Number('') === 0): a price, value or limit of 0 is "not entered yet", never a real value.
    if (DRAFT_POSITIVE_FIELDS.includes(key) && !(Number(value) > 0)) continue;
    out[key] = value;
  }
  if (type === GIFT_TYPE.OFFER && (rules?.peopleCount == null)) {
    delete out.offer_conditions_nl;
    delete out.offer_conditions_en;
  }
  if (!rules?.validityDays) delete out.validity_days;
  return { ...out, save_as_draft: true };
}

/**
 * The inverse — loads a real `gifts` row (API_DOCS_LG.md §9's shape) back
 * into the wizard store's { details, rules } shape, for Edit. Offer's
 * peopleCount/reservationRequired are best-effort recovered via
 * parseOfferConditions (see that function's own doc comment for the
 * fallback behavior when the text doesn't match).
 */
export function giftToWizardState(gift) {
  // UXUI pack §5 — images[0] IS image_url by construction (pickEditable()
  // keeps them in sync server-side); the rest of the array are the real
  // "extra photos" this wizard edit should show back.
  const extraImages = (gift.images ?? []).slice(1);

  const details =
    gift.type === GIFT_TYPE.VALUE
      ? {
          imageUrl: gift.image_url,
          extraImages,
          togetherEligible: gift.together_eligible ?? 'unknown',
          togetherTermsNl: gift.together_terms_nl ?? '',
          togetherTermsEn: gift.together_terms_en ?? '',
          menuPhotoId: gift.menu_photo_id ?? null,
          video: gift.video_url ? { url: gift.video_url, previewUrl: gift.video?.url ?? null } : null,
          name: gift.title_nl ?? '',
          shortDescription: gift.description_nl ?? '',
          // Task 1: a draft may not have its amount / price yet; show an empty field, never 0.
          giftAmount: gift.value_cents != null ? gift.value_cents / 100 : undefined,
          sellingPrice: gift.price_cents != null ? gift.price_cents / 100 : undefined,
          isFlexibleValue: !!gift.is_flexible_value,
          flexibleMarkup: (gift.flexible_markup_cents ?? 0) / 100,
          enabledAmounts: gift.is_flexible_value ? (gift.enabled_value_cents ?? []) : (gift.value_cents ? [gift.value_cents] : []),
        }
      : {
          imageUrl: gift.image_url,
          extraImages,
          togetherEligible: gift.together_eligible ?? 'unknown',
          togetherTermsNl: gift.together_terms_nl ?? '',
          togetherTermsEn: gift.together_terms_en ?? '',
          menuPhotoId: gift.menu_photo_id ?? null,
          video: gift.video_url ? { url: gift.video_url, previewUrl: gift.video?.url ?? null } : null,
          name: gift.title_nl ?? '',
          shortDescription: gift.description_nl ?? '',
          sellingPrice: gift.price_cents != null ? gift.price_cents / 100 : undefined,
          referenceValue: gift.reference_value_cents != null ? gift.reference_value_cents / 100 : undefined,
          showValueOnVoucher: gift.show_value_on_voucher === true,
          inclusions: gift.inclusions ?? [],
          deliveryEnabled: !!gift.delivery_enabled,
          allergensNl: gift.allergens_nl ?? '',
          allergensEn: gift.allergens_en ?? '',
          deliveryAck: !!gift.delivery_ack_at,
        };

  let rules;
  if (gift.type === GIFT_TYPE.VALUE) {
    rules = {
      // Task 1: a draft without a validity yet keeps the Gift Maker's own 24-month default (rules step), not an empty field.
      ...(gift.validity_days != null ? { validityDays: gift.validity_days } : {}),
      quantityLimit: gift.quantity_limit,
      endDate: gift.end_date,
      terms: gift.offer_conditions_nl || '',
    };
  } else {
    const parsed = parseOfferConditions(gift.offer_conditions_nl);
    rules = {
      // Task 1: a draft without a validity yet keeps the Gift Maker's own 24-month default (rules step), not an empty field.
      ...(gift.validity_days != null ? { validityDays: gift.validity_days } : {}),
      peopleCount: parsed.peopleCount ?? 1,
      reservationRequired: parsed.reservationRequired,
      quantityLimit: gift.quantity_limit,
      endDate: gift.end_date,
      terms: parsed.restText,
    };
  }

  // #34 / #40: the Gift's own usage options come back into step 2 (none saved = empty: a deliberate choice is required)
  if (Array.isArray(gift.usage_options)) rules.usageOptions = gift.usage_options;
  // Gebruik & Contact V2.6: the Gift's own stored rules; defaults are never reapplied to an existing Gift. A Gift saved before V2.6 has
  // no rules: its saved reservation terms become the answer (required -> 'required'), so existing data is kept; a non-draft Gift
  // without a reservation reads 'none' (what customers already saw). A new-style draft saved before answering stays unanswered.
  if (gift.usage_contact && typeof gift.usage_contact === 'object') {
    rules.usageContact = { ...gift.usage_contact };
  } else {
    const legacy = reservationStatus(gift.offer_conditions_nl, gift.offer_conditions_en).status === 'required' ? 'required' : gift.status && gift.status !== 'draft' ? 'none' : null;
    rules.usageContact = legacy ? { on_site: legacy, pickup: legacy } : {};
  }
  rules.usageInstructionsNl = gift.usage_instructions_nl ?? '';
  rules.usageInstructionsEn = gift.usage_instructions_en ?? '';
  rules.usageProvisional = gift.usage_provisional === true;
  rules.usagePrefill = 'existing';
  return { details, rules };
}
