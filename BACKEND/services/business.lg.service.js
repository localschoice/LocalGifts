/**
 * services/business.lg.service.js
 *
 * Data layer for the Business OS Localgifts management page — Create Gift
 * wizard, Manage list, and the merchant dashboard (brief §8). Deliberately
 * small: no CRM, no advanced analytics, matching the rest of the domain
 * service triads (business.deals.service.js, business.offers.service.js, …).
 */

import { parseEnabledValueCents } from '../lib/giftAmounts.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_STATUS, GIFT_TYPE, GIFT_INSTANCE_STATUS, GIFT_TEMPLATE_REDEEMED_STATUSES, GIFT_CATEGORIES, MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY, validateGiftForPublish, VALUE_GIFT_DENOMINATIONS_CENTS } from '../constants/localgifts.js';
import { isReferenceValueVerified, validateReferenceValue } from '../constants/voucher.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { isOnboardingInProgress, assertFieldsNotLocked, MATERIAL_GIFT_FIELDS, MATERIAL_LOCATION_FIELDS, REVIEWED_GIFT_FIELDS } from './business.onboarding.service.js';
import { getLocationSubcategoryOptions } from './business.locationCategories.service.js';
import { stageOrMergeGiftChange } from './giftChange.service.js';
import { getCanonicalLgFinancialOverview } from './lg.financial.service.js';
import { getBusinessUsageOptions, USAGE_OPTIONS } from './business.preferences.service.js';
import { applyUsageContact, usagePublishIssue } from './usageContact.service.js';
import { applyGiftVideo } from './business.giftVideo.service.js';
import { pruneRemovedVideoSlides } from './lg.discoverThemes.service.js';

const GIFT_FIELDS = `
  id, location_id, type, title_nl, title_en, description_nl, description_en,
  category, category_label_id, price_cents, value_cents, reference_value_cents, reference_value_verified_at, offer_conditions_nl,
  offer_conditions_en, validity_days, end_date, quantity_limit, quantity_sold,
  status, image_url, images, inclusions, is_flexible_value, enabled_value_cents, flexible_markup_cents, sort_order, created_at, updated_at,
  together_eligible, together_terms_nl, together_terms_en, together_verified_at,
  delivery_enabled, allergens_nl, allergens_en, delivery_ack_at,
  usage_options
`;

// Gift Page V2 (migration 240): the optional Menu & Prijzen reference. Read and written next to GIFT_FIELDS, but tolerated while the column
// does not exist yet (giftQuery below retries without it), so this release can go out before the migration is applied.
// Same for "Toon waarde op de cadeaubon" (migration 242, Surprise only).
const MENU_REF_FIELD = 'menu_photo_id';
export const SHOW_VALUE_FIELD = 'show_value_on_voucher';
// #9 (migration 259): the Gift's one optional video (identity URL of a validated upload, business.giftVideo.service.js).
export const VIDEO_FIELD = 'video_url';
// Gebruik & Contact V2.6 (migration 271): per-Gift contact rules, extra instructions, provisional prefill marker.
export const USAGE_CONTACT_FIELDS = ['usage_contact', 'usage_instructions_nl', 'usage_instructions_en', 'usage_provisional'];
const OPTIONAL_GIFT_COLUMNS = [MENU_REF_FIELD, SHOW_VALUE_FIELD, VIDEO_FIELD, ...USAGE_CONTACT_FIELDS];
export const isMissingGiftColumn = (error, column) => !!error
  && new RegExp(column).test(error.message ?? '')
  && (error.code === '42703' || error.code === 'PGRST204' || /does not exist|schema cache/i.test(error.message ?? ''));
export const isMissingMenuRefColumn = (error) => isMissingGiftColumn(error, MENU_REF_FIELD);
const missingOptionalColumn = (error, columns = OPTIONAL_GIFT_COLUMNS) => columns.find((c) => isMissingGiftColumn(error, c)) ?? null;

/**
 * Runs a gifts query with the optional columns, and once more without each one that does not exist yet (before migrations 240 / 242). A
 * failed statement wrote nothing, so the retry is safe for inserts and updates too. `build(fields, patch)` returns the Supabase query.
 */
async function giftQuery(build, patch) {
  let optional = [...OPTIONAL_GIFT_COLUMNS];
  let row = patch;
  for (;;) {
    const result = await build([GIFT_FIELDS.trim(), ...optional].join(', '), row);
    const missing = missingOptionalColumn(result.error, optional);
    if (!missing) return result;
    optional = optional.filter((c) => c !== missing);
    if (row) { const { [missing]: _ignored, ...rest } = row; row = rest; }
  }
}

// `category` is handled separately by resolveCategoryFields() below, never
// passed through as-is — see its own doc comment for why.
const EDITABLE_FIELDS = [
  'type', 'title_nl', 'title_en', 'description_nl', 'description_en',
  'price_cents', 'value_cents', 'reference_value_cents', 'offer_conditions_nl', 'offer_conditions_en',
  'validity_days', 'end_date', 'quantity_limit', 'image_url', 'sort_order',
  // UXUI pack §5 — images/inclusions are plain arrays, not scalars; `''`
  // never applies to them (pickEditable's own `=== '' ? null` coercion
  // below is a no-op for an array body value, left as the same shared
  // loop rather than a special-cased second pass for 3 fields).
  'images', 'inclusions', 'is_flexible_value', 'flexible_markup_cents',
  // Client decision 11 Nov 2026: the amounts a multi-amount Value Gift offers (normalizeAmounts below derives the rest).
  'enabled_value_cents',
  // Gift Wrapped 2.0 (#52 part B): does the Gift's own conditions let the giver take part (Together)? yes | no | unknown. Non-material.
  'together_eligible', 'together_terms_nl', 'together_terms_en',
  // Home Delivery (migration 227): per-Gift switch (Offer only) + allergen information. Reviewed like the rest of the Offer content.
  'delivery_enabled', 'allergens_nl', 'allergens_en',
  // #34 / #40 (migration 237): "Waar te gebruiken?" per Gift, checked against the business's own preferences (applyUsageOptions).
  'usage_options',
  // Gift Page V2 (migration 240): optional Menu & Prijzen reference, one of this location's own menu photos (applyMenuPhotoReference).
  'menu_photo_id',
  // Client request 26 Nov 2026 (migration 242): Surprise only, print the t.w.v. on the voucher (for the purchaser only, lg.voucher.service.js).
  'show_value_on_voucher',
  // #9 (migration 259): one optional video per Gift (applyGiftVideo checks it is a validated upload of this location).
  'video_url',
  // Gebruik & Contact V2.6 (migration 271): "Is vooraf contact nodig?" per method, instructions, provisional prefill (applyUsageContact).
  'usage_contact', 'usage_instructions_nl', 'usage_instructions_en', 'usage_provisional',
];

function pickEditable(body) {
  const out = {};
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) out[key] = body[key] === '' ? null : body[key];
  }
  // `image_url` stays in sync as images[0] (migration 172's own backfill
  // convention) whenever images is being written — so any caller still
  // reading the legacy single-image column (display-only fallbacks,
  // Discover cards not yet updated) keeps seeing something real, not a
  // stale/blank value once a gift gains a real gallery.
  if (out.images !== undefined) {
    out.image_url = Array.isArray(out.images) && out.images.length ? out.images[0] : null;
  }
  // Extra Together terms only make sense when Together is confirmed: anything else clears them.
  if (out.together_eligible !== undefined && out.together_eligible !== 'yes') {
    out.together_terms_nl = null;
    out.together_terms_en = null;
  }
  if (out.delivery_enabled !== undefined) out.delivery_enabled = out.delivery_enabled === true;
  if (out.show_value_on_voucher !== undefined) out.show_value_on_voucher = out.show_value_on_voucher === true;
  // A Choice (value) Gift prints its own amount; the switch exists for a Surprise only.
  if (out.type === 'value') out.show_value_on_voucher = false;
  return out;
}

/**
 * Home Delivery (migration 227): only an Offer / Verrassing can include delivery; the restaurant acknowledges the fixed meal + included
 * delivery promise (body.delivery_ack) when switching it on, and such a Gift is valid for at least 24 months. Mutates `fields`.
 */
function applyDeliveryRules(fields, body, current = null) {
  const type = fields.type ?? current?.type;
  const enabled = fields.delivery_enabled ?? current?.delivery_enabled ?? false;
  if (!enabled) return;
  if (type !== 'offer') throw Object.assign(new Error('Home delivery is only possible for an Offer (Verrassing) Gift.'), { status: 400, code: 'delivery_offer_only' });
  const validity = Number(fields.validity_days ?? current?.validity_days ?? 0);
  if (validity && validity < 730) throw Object.assign(new Error('A delivery Gift is valid for at least 24 months.'), { status: 400, code: 'delivery_min_validity' });
  if (fields.delivery_enabled === true && !current?.delivery_ack_at) {
    if (body.delivery_ack !== true) throw Object.assign(new Error('Confirm the fixed meal and included delivery promise.'), { status: 400, code: 'delivery_ack_required' });
    fields.delivery_ack_at = new Date().toISOString();
  }
}

/**
 * #34 / #40 (24 Nov 2026): a Gift's usage options must be known values and (for the business itself) only ones its Business Preferences
 * offer. With no preference chosen yet, "In de zaak" is the one option available. Empty = not set (null). Mutates `fields`.
 */
export async function applyUsageOptions(fields, locationId, { isAdmin = false } = {}) {
  if (fields.usage_options === undefined) return;
  const raw = fields.usage_options;
  if (raw === null || (Array.isArray(raw) && raw.length === 0)) { fields.usage_options = null; return; }
  if (!Array.isArray(raw) || raw.some((v) => !USAGE_OPTIONS.includes(v))) {
    throw Object.assign(new Error(`usage_options must be a list of: ${USAGE_OPTIONS.join(', ')}`), { status: 400, code: 'usage_options_invalid' });
  }
  const wanted = USAGE_OPTIONS.filter((v) => raw.includes(v)); // known order, no duplicates
  if (!isAdmin) {
    const offered = await getBusinessUsageOptions(locationId);
    const allowed = offered === null ? USAGE_OPTIONS : offered.length ? offered : ['on_site'];
    const outside = wanted.filter((v) => !allowed.includes(v));
    if (outside.length) {
      throw Object.assign(new Error('This usage option is not switched on in your Business preferences.'), { status: 400, code: 'usage_not_in_preferences', options: outside });
    }
  }
  fields.usage_options = wanted;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Gift Page V2 (client pack 25 Nov 2026): the optional menu reference must be one of the Store Page menu photos of the Gift's OWN location
 * (location_menu_photos). Null / '' = no preference. Anything else is refused with 400 invalid_menu_photo. Mutates `fields`.
 */
export async function applyMenuPhotoReference(fields, locationId) {
  if (fields[MENU_REF_FIELD] === undefined) return;
  const raw = fields[MENU_REF_FIELD];
  if (raw === null || raw === '') { fields[MENU_REF_FIELD] = null; return; }
  const invalid = () => Object.assign(new Error('This menu photo does not belong to this business.'), { status: 400, code: 'invalid_menu_photo' });
  if (typeof raw !== 'string' || !UUID_RE.test(raw)) throw invalid();
  const { data, error } = await supabaseAdmin
    .from('location_menu_photos')
    .select('id')
    .eq('id', raw)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw invalid();
}

/**
 * "Can be used for" — a merchant no longer picks their location's own MAIN
 * category (that's already known, `locations.main_category_id`); they pick
 * one of ITS subcategories instead, exactly like the Menu form. The client
 * still only ever sends one `category` value on the wizard payload — either
 * a category_labels.id (a subcategory pick) or, when that location has no
 * main category assigned yet and the frontend fell back to the old fixed
 * list (see getLocationSubcategoryOptions), one of the legacy GIFT_CATEGORIES
 * slugs directly. This tells the two apart by shape and resolves both
 * `gifts.category` (still required — NOT NULL + CHECK, unchanged) and the
 * new `gifts.category_label_id` from it.
 *
 * Returns {} (nothing to change) when `rawCategory` is undefined — lets a
 * partial PATCH that isn't touching category skip this entirely.
 */
async function resolveCategoryFields(locationId, rawCategory) {
  if (rawCategory === undefined) return {};

  const normalized = String(rawCategory)
    .trim()
    .toLowerCase()
    .replace(/ & /g, '_')
    .replace(/[\s-]+/g, '_');

  const mappedLegacy = normalized === 'services' ? 'services_care' : normalized;

  if (GIFT_CATEGORIES.includes(mappedLegacy)) {
    // If location has no main_category_id, try to sync it from main_categories table
    const { data: mainCat } = await supabaseAdmin
      .from('main_categories')
      .select('id, slug')
      .ilike('name', String(rawCategory).trim())
      .maybeSingle();

    if (mainCat?.id) {
      await supabaseAdmin
        .from('locations')
        .update({ main_category_id: mainCat.id })
        .eq('id', locationId)
        .is('main_category_id', null);
    }

    return { category: mappedLegacy, category_label_id: null };
  }

  if (UUID_RE.test(String(rawCategory))) {
    const { data: subcat } = await supabaseAdmin
      .from('category_labels')
      .select('id, main_category_id, main_category:main_categories(slug)')
      .eq('id', rawCategory)
      .maybeSingle();

    if (subcat?.main_category?.slug) {
      const legacyCat = MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY[subcat.main_category.slug] || 'services_care';
      return { category: legacyCat, category_label_id: subcat.id };
    }

    const { data: mainCat } = await supabaseAdmin
      .from('main_categories')
      .select('id, slug')
      .eq('id', rawCategory)
      .maybeSingle();

    if (mainCat?.slug) {
      const legacyCat = MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY[mainCat.slug] || 'services_care';
      return { category: legacyCat, category_label_id: null };
    }
  }

  if (!GIFT_CATEGORIES.includes(rawCategory)) {
    const err = new Error(`category must be one of: ${GIFT_CATEGORIES.join(', ')}, or a valid category name`);
    err.status = 422;
    throw err;
  }

  return { category: rawCategory, category_label_id: null };
}

/**
 * Same ownership-check pattern every business.*.service.js re-implements —
 * confirms `locationId` belongs to the authenticated partner before any read/write.
 */
export async function assertOwnedLocation(locationId, partnerId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, active, accepts_lg_card') // active/accepts_lg_card: review-doc item 6 ("LG Card") — business.lg.scan.controller.js's redemption fallback needs these, purely additive for every other existing caller
    .eq('id', locationId)
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Ownership-free lookup — Redeem PIN sessions (Phase 2, TASK 6) have no
 * partnerId to check against (see middleware/requireRedeemPinAuth.js), so
 * the redeem routes need to resolve a location without the usual
 * assertOwnedLocation partner-ownership filter. Callers using this MUST
 * independently confirm the request is authorized some other way (a valid
 * PIN session whose own locationId claim matches) — this function only
 * confirms the location exists, nothing about who may act on it.
 */
/** Review-doc item 6 ("LG Card") — the business-facing write side of the per-location toggle. */
export async function updateLgCardSettings(locationId, acceptsLgCard) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .update({ accepts_lg_card: acceptsLgCard })
    .eq('id', locationId)
    .select('id, accepts_lg_card')
    .single();
  if (error) throw error;
  return data;
}

export async function getLocationById(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id, active, accepts_lg_card') // active/accepts_lg_card: review-doc item 6 ("LG Card") — see assertOwnedLocation's own comment
    .eq('id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function listGifts(locationId) {
  const { data, error } = await giftQuery((fields) => supabaseAdmin
    .from('gifts')
    .select(fields)
    .eq('location_id', locationId)
    .order('created_at', { ascending: false }));

  if (error) throw error;
  return data ?? [];
}

/**
 * TASK 37 (Phase 8, part 4) — the merchant's own "is this Gift under
 * review, or was it rejected" surface. A Gift can accumulate more than one
 * `gift_review_requests` row over its lifetime (a rejection followed by a
 * resubmit inserts a FRESH row rather than reopening the rejected one —
 * see checkGiftReviewGate's own doc comment for why); only the MOST
 * RECENT one is ever relevant to what a merchant should see right now.
 */
export async function getLatestGiftReviewRequest(giftId) {
  const { data, error } = await supabaseAdmin
    .from('gift_review_requests')
    .select('*')
    .eq('gift_id', giftId)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Bulk version for the Gifts LIST page — one query for every gift on the
 * page, not N+1. Returns { [gift_id]: latestReviewRequest }.
 */
export async function getLatestReviewRequestsForGifts(giftIds) {
  if (!giftIds || giftIds.length === 0) return {};

  const { data, error } = await supabaseAdmin
    .from('gift_review_requests')
    .select('*')
    .in('gift_id', giftIds)
    .order('requested_at', { ascending: false });

  if (error) throw error;

  const map = {};
  for (const row of data ?? []) {
    if (!map[row.gift_id]) map[row.gift_id] = row; // first seen per gift_id wins — rows are already newest-first
  }
  return map;
}

export async function getGiftByIdAndLocation(giftId, locationId) {
  const { data, error } = await giftQuery((fields) => supabaseAdmin
    .from('gifts')
    .select(fields)
    .eq('id', giftId)
    .eq('location_id', locationId)
    .maybeSingle());

  if (error) throw error;
  return data;
}

/**
 * Phase 4, TASK 16 — the Gift Detail page's "Redeemed"/"Revenue" stats,
 * previously not returned anywhere (only quantity_sold was, straight off
 * the `gifts` row). Computed from `gift_instances` scoped to this one gift
 * template, same "revenue = sum(price_paid_cents) over non-refunded
 * instances" convention business.lg.sales.service.js:listSalesForLocation
 * already established for the Sales list summary — reused here, not
 * re-derived, so the two screens can never silently disagree on what
 * "revenue" means.
 */
export async function getGiftStats(giftId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('status, price_paid_cents')
    .eq('gift_template_id', giftId)
    .eq('location_id', locationId);

  if (error) throw error;
  const rows = data ?? [];

  const redeemedCount = rows.filter((r) => GIFT_TEMPLATE_REDEEMED_STATUSES.includes(r.status)).length;
  const revenueCents = rows
    .filter((r) => r.status !== GIFT_INSTANCE_STATUS.REFUNDED)
    .reduce((sum, r) => sum + (r.price_paid_cents ?? 0), 0);

  return { redeemed_count: redeemedCount, revenue_cents: revenueCents };
}

// Pre-launch 50-point check #15 fix — the real, non-bypassable enforcement
// point. `business.lg.controller.js:validateGiftFields` already checks
// this for the business-facing create/update routes (nicer, field-level
// error before ever reaching the DB layer), but `adminGive.gift.service.js:
// updateBaseFields` (the separate Give Admin Gift-editor path) calls
// `updateGift` directly, bypassing that controller entirely — confirmed by
// reading its own call site. Checked here too so EVERY caller, business or
// admin, goes through the same real guarantee, not just whichever
// controller happened to remember to ask.
// UXUI pack §5/§6 — a flexible Value gift (`is_flexible_value: true`) is
// NOT bound to one merchant-fixed tile; `value_cents` still gets set here
// (to the lowest tier — see migration 172's own comment), but the real
// requirement loosens: it only needs to be A valid tier, not a merchant
// CHOICE among them, since the customer re-picks on Gift Detail anyway.
// Same validation call either way — `VALUE_GIFT_DENOMINATIONS_CENTS`
// already allows any of the 4 tiles, flexible or not; nothing to loosen
// in the actual check, just documenting why this still runs for both.
function assertValueGiftDenomination(body) {
  if (body.value_cents === undefined || body.value_cents === null) return;
  if (!VALUE_GIFT_DENOMINATIONS_CENTS.includes(Number(body.value_cents))) {
    const err = new Error(`value_cents must be one of the fixed voucher denominations: ${VALUE_GIFT_DENOMINATIONS_CENTS.join(', ')}`);
    err.status = 400;
    err.code = 'invalid_value_cents';
    throw err;
  }
}

/**
 * Client decision 11 Nov 2026 - one Value Gift with several amounts. When a patch sets `enabled_value_cents` (or changes the markup of a
 * Gift that has amounts), the Gift becomes/stays a flexible Value Gift and its catalog fields follow the lowest amount: `value_cents` and
 * `price_cents` = lowest amount (existing flexible convention, migration 172: the apps add `flexible_markup_cents` on display, "From EUR X").
 * The charge for the amount the buyer picks is computed at checkout (lg.checkout.service.js:resolveGiftChargeAmountCents). `null` clears
 * the amounts (the Gift is then off sale until it has some).
 * `current` = the stored Gift ({ type, flexible_markup_cents, enabled_value_cents }) or null on create.
 */
export function normalizeAmounts(patch, current = null) {
  const touchesAmounts = patch.enabled_value_cents !== undefined;
  const touchesMarkup = patch.flexible_markup_cents !== undefined && Array.isArray(current?.enabled_value_cents) && current.enabled_value_cents.length > 0;
  if (!touchesAmounts && !touchesMarkup) return;
  if (touchesAmounts && patch.enabled_value_cents === null) return;
  const fail = (code, message) => { const err = new Error(message); err.status = 400; err.code = code; throw err; };
  const parsed = parseEnabledValueCents(touchesAmounts ? patch.enabled_value_cents : current.enabled_value_cents);
  if (!parsed.ok) fail(parsed.error, parsed.error === 'amounts_required' ? 'Choose at least one amount.' : `Amounts must be among ${VALUE_GIFT_DENOMINATIONS_CENTS.join(', ')}.`);
  if ((patch.type ?? current?.type) !== GIFT_TYPE.VALUE) fail('amounts_value_only', 'Only a Choice (Value) Gift has amounts.');
  patch.enabled_value_cents = parsed.value;
  patch.is_flexible_value = true;
  patch.value_cents = parsed.value[0];
  patch.price_cents = parsed.value[0];
}

/**
 * Voucher 1.0: the t.w.v. of an Offer. Optional while drafting (empty is stored as null), required at submit/publish. A Value Gift never
 * has one. Admin verifies it during review (admin.lg.service.js:verifyGiftReferenceValue).
 */
function normalizeReferenceValue(patch, { type, priceCents }) {
  if (patch.reference_value_cents === undefined) return;
  if (type !== GIFT_TYPE.OFFER || patch.reference_value_cents === null) {
    patch.reference_value_cents = null;
    return;
  }
  patch.reference_value_cents = Number(patch.reference_value_cents);
  const issue = validateReferenceValue(patch.reference_value_cents, priceCents);
  if (issue) {
    const err = new Error(issue);
    err.status = 400;
    err.code = 'invalid_reference_value';
    throw err;
  }
}

/**
 * Simplified gift mapping (27 Oct 2026): a business never picks a category. The old NOT NULL `gifts.category` is only a placeholder
 * taken from the business's own category until Admin classifies the Gift (which then keeps it in step with the first category).
 * Give / Discover never read it for matching.
 */
async function placeholderCategoryFields(locationId) {
  const { data: loc } = await supabaseAdmin.from('locations').select('main_category_id, main_category:main_categories(slug)').eq('id', locationId).maybeSingle();
  const legacy = MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY[loc?.main_category?.slug] ?? 'shops';
  return { category: legacy, category_label_id: null };
}

export async function createGift(locationId, body) {
  assertValueGiftDenomination(body);
  const categoryFields = body.category === undefined ? await placeholderCategoryFields(locationId) : await resolveCategoryFields(locationId, body.category);
  const editable = pickEditable(body);
  applyDeliveryRules(editable, body);
  await applyUsageOptions(editable, locationId);
  applyUsageContact(editable);
  await applyMenuPhotoReference(editable, locationId);
  await applyGiftVideo(editable, locationId);
  normalizeAmounts(editable);
  normalizeReferenceValue(editable, { type: editable.type, priceCents: editable.price_cents });

  const { data, error } = await giftQuery((fields, row) => supabaseAdmin
    .from('gifts')
    .insert(row)
    .select(fields)
    .single(), { location_id: locationId, status: GIFT_STATUS.DRAFT, ...editable, ...categoryFields });

  if (error) throw error;
  return data;
}

/**
 * Real, direct user-found gap: `resolveGiftStepTarget` (onboardingRoute.js)
 * has, since the "Flower It" duplicate-Gifts fix, sent a business with 2+
 * candidate Gifts to the Gifts LIST "where the duplicates are actually
 * visible and deletable" — but no delete capability existed anywhere in
 * this codebase, business or admin. A business stuck with duplicates (e.g.
 * "Tofa-3", 3 draft Gifts) had no way to get back to exactly one: clicking
 * "Create new Gift" (the only button that page offered) only made a 4th,
 * so `gift_complete` could never become true and onboarding was a genuine,
 * permanent dead end.
 *
 * Deliberately narrow, not a general Gift-deletion feature: only a DRAFT
 * Gift with zero real `gift_instances` can be deleted (a published/paused
 * Gift, or one with even a single real purchase, is real financial history
 * — Critical Blocker #1's "every financial total must be traceable to
 * underlying transactions" rules out ever silently removing that), and the
 * Gift currently tracked as this business's official onboarding submission
 * (`partners.onboarding_gift_id`) is explicitly protected — deleting it
 * would either orphan a `gifts(id)` foreign key or silently swap out what
 * the business already submitted for review.
 */
export async function deleteGift(giftId, locationId) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .select('id, status, location_id')
    .eq('id', giftId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!gift) {
    const err = new Error('Gift not found');
    err.status = 404;
    err.code = 'gift_not_found';
    throw err;
  }
  if (gift.status !== GIFT_STATUS.DRAFT) {
    const err = new Error('Only a draft Gift can be deleted — publish it and use Pause instead, or contact support.');
    err.status = 409;
    err.code = 'not_draft';
    throw err;
  }

  // Client answer 11 (19 Nov 2026): deleting a draft must never affect a Gift that is in review.
  const latestReview = await getLatestGiftReviewRequest(giftId);
  if (latestReview?.status === 'pending') {
    const err = new Error('This Gift is in review and cannot be deleted.');
    err.status = 409;
    err.code = 'in_review';
    throw err;
  }

  const { count: instanceCount, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .select('id', { count: 'exact', head: true })
    .eq('gift_template_id', giftId);
  if (instErr) throw instErr;
  if (instanceCount > 0) {
    const err = new Error('This Gift has real purchases and cannot be deleted.');
    err.status = 409;
    err.code = 'has_instances';
    throw err;
  }

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .select('partner_id')
    .eq('id', locationId)
    .maybeSingle();
  if (locErr) throw locErr;
  if (location?.partner_id) {
    const { data: partner, error: partnerErr } = await supabaseAdmin
      .from('partners')
      .select('onboarding_gift_id')
      .eq('id', location.partner_id)
      .maybeSingle();
    if (partnerErr) throw partnerErr;
    if (partner?.onboarding_gift_id === giftId) {
      const err = new Error('This is the Gift currently submitted with your onboarding application and cannot be deleted.');
      err.status = 409;
      err.code = 'is_onboarding_gift';
      throw err;
    }
  }

  const { error: delError } = await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  if (delError) throw delError;
  return { id: giftId };
}

/** Subcategory options for the Gift wizard's "Can be used for" field —
 * identical to the Menu form's own category dropdown, see
 * business.locationCategories.service.js's doc comment. */
export async function getGiftCategoryOptions(locationId) {
  return getLocationSubcategoryOptions(locationId);
}

export async function updateGift(giftId, locationId, body, { isAdmin = false } = {}) {
  // Pre-launch 50-point check #15 fix — deliberately NOT a blanket
  // `assertValueGiftDenomination(body)` here like createGift's. Real,
  // confirmed risk found while adding this: 24 existing `gifts` rows
  // (several genuine catalog content, not just [SMOKE TEST] rows — e.g.
  // a real "€40 FitZone Credit") already have an off-tier `value_cents`
  // from before this restriction existed. This form is fully controlled
  // (react-hook-form's `values: details`), so saving an UNRELATED field
  // (e.g. just the description) resubmits the gift's own current,
  // unchanged `value_cents` too — a blanket check would reject that
  // harmless resave outright, a real regression for existing published
  // Gifts. Only a genuine ATTEMPT TO CHANGE the value to a new, still-
  // invalid number is rejected below (after the current value is read) —
  // resubmitting an already-off-tier value unchanged is allowed through,
  // same "don't retroactively break legacy data" posture this project
  // already takes elsewhere (e.g. the material-field lock's own onboarding-
  // status scoping just below).
  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — material-field
  // lock, same reasoning as business.profile.service.js:updateProfile's
  // own guard. Reads onboarding_status via this Gift's location's partner —
  // an admin-managed location (no self-registration, 'live' by default) is
  // a harmless no-op here, same as that other guard.
  const { data: owner, error: ownerErr } = await supabaseAdmin
    .from('locations')
    .select('partner_id, partner:partners(onboarding_status)')
    .eq('id', locationId)
    .maybeSingle();
  if (ownerErr) throw ownerErr;
  const onboardingStatus = owner?.partner?.onboarding_status;
  // Client doc "3 Critical blockers" — point 3, "Admin must have full
  // manual control over ALL Business data at any time": this material lock
  // exists to stop the BUSINESS from silently changing an already-approved
  // Gift's terms out from under a pending payment/activation — it was never
  // meant to block an ADMIN correction, which is the exact opposite
  // problem (an admin fixing something the business got wrong). Found live
  // via a real browser test: an admin correcting a Gift's price at
  // `approved_awaiting_payment` got a raw 409 `field_locked` before this
  // fix, even though the whole point of this feature is admin control at
  // any onboarding status.
  if (!isAdmin) assertFieldsNotLocked(onboardingStatus, body, MATERIAL_GIFT_FIELDS);

  if (body.value_cents !== undefined && body.value_cents !== null) {
    const { data: currentValue, error: currentValueErr } = await supabaseAdmin
      .from('gifts')
      .select('value_cents')
      .eq('id', giftId)
      .eq('location_id', locationId)
      .maybeSingle();
    if (currentValueErr) throw currentValueErr;
    if (Number(body.value_cents) !== currentValue?.value_cents) {
      assertValueGiftDenomination(body);
    }
  }

  const categoryFields = await resolveCategoryFields(locationId, body.category);
  const updateData = { ...pickEditable(body), ...categoryFields };
  const currentGift = await getGiftByIdAndLocation(giftId, locationId).catch(() => null);
  applyDeliveryRules(updateData, body, currentGift);
  await applyUsageOptions(updateData, locationId, { isAdmin });
  applyUsageContact(updateData, currentGift);
  await applyMenuPhotoReference(updateData, locationId);
  await applyGiftVideo(updateData, locationId);
  if (updateData.enabled_value_cents !== undefined || updateData.flexible_markup_cents !== undefined) {
    const { data: curAmounts, error: amtErr } = await supabaseAdmin.from('gifts').select('type, flexible_markup_cents, enabled_value_cents').eq('id', giftId).eq('location_id', locationId).maybeSingle();
    if (amtErr) throw amtErr;
    normalizeAmounts(updateData, curAmounts);
  }
  if (Object.keys(updateData).length === 0) {
    return getGiftByIdAndLocation(giftId, locationId);
  }

  // Voucher 1.0: reads the stored Gift for the validation; the verification reset comes further down, once it is known what is written now.
  let currentReference = null;
  if (updateData.reference_value_cents !== undefined) {
    const { data: cur, error: curErr } = await supabaseAdmin.from('gifts').select('type, price_cents, reference_value_cents').eq('id', giftId).eq('location_id', locationId).maybeSingle();
    if (curErr) throw curErr;
    currentReference = cur;
    normalizeReferenceValue(updateData, { type: updateData.type ?? cur?.type, priceCents: updateData.price_cents ?? cur?.price_cents });
  }

  // #52 client answers (19 Oct 2026): Together needs the business's "yes" AND LocalGifts Admin verification. Changing the answer or the
  // extra terms (by anyone) resets the verification: only an Admin can verify again (Together review).
  if (updateData.together_eligible !== undefined || updateData.together_terms_nl !== undefined || updateData.together_terms_en !== undefined) {
    const { data: cur, error: curErr } = await supabaseAdmin.from('gifts').select('together_eligible, together_terms_nl, together_terms_en').eq('id', giftId).eq('location_id', locationId).maybeSingle();
    if (curErr) throw curErr;
    const unchanged = !!cur
      && (updateData.together_eligible === undefined || updateData.together_eligible === cur.together_eligible)
      && (updateData.together_terms_nl === undefined || (updateData.together_terms_nl ?? null) === (cur.together_terms_nl ?? null))
      && (updateData.together_terms_en === undefined || (updateData.together_terms_en ?? null) === (cur.together_terms_en ?? null));
    if (!unchanged) {
      updateData.together_verified_at = null;
      updateData.together_verified_by = null;
    }
  }

  // Pre-launch QA fix (point 7, "Material changes after approval"), since extended to every customer-visible field: once approved, a change
  // goes through Admin review before it takes effect (giftChange.service.js). "Approved" is a live business's published OR paused Gift:
  // resuming a paused Gift needs no review, so an edit made while paused would otherwise reach customers unreviewed. A draft, or any Gift of a
  // business still onboarding, has no approved public terms yet and keeps writing through (the pre-live lock above governs that window).
  // What is left in `restPatch` (stock, sort order, Together) applies immediately.
  // An Admin edit never stages: Admin is who the request would be waiting for ("3 Critical blockers" point 3, full manual control).
  let restPatch = updateData;
  let changeRequest = null;
  if (!isAdmin && onboardingStatus === 'live' && owner?.partner_id) {
    const readReviewed = (fields) => supabaseAdmin
      .from('gifts')
      .select(`status, ${fields.join(', ')}`)
      .eq('id', giftId)
      .eq('location_id', locationId)
      .maybeSingle();
    let reviewed = REVIEWED_GIFT_FIELDS;
    let { data: currentGift, error: currentErr } = await readReviewed(reviewed);
    for (let missing = missingOptionalColumn(currentErr); missing; missing = missingOptionalColumn(currentErr)) {
      // before migration 240 / 242: nothing to stage for that column (it could never be applied)
      reviewed = reviewed.filter((f) => f !== missing);
      delete updateData[missing];
      ({ data: currentGift, error: currentErr } = await readReviewed(reviewed));
    }
    if (currentErr) throw currentErr;
    if (currentGift?.status === GIFT_STATUS.PUBLISHED || currentGift?.status === GIFT_STATUS.PAUSED) {
      ({ restPatch, changeRequest } = await stageOrMergeGiftChange(giftId, owner.partner_id, updateData, currentGift, { baseRequestId: body.pending_change_id }));
    }
  }

  // A changed t.w.v. is unverified again. On a live Gift the change is staged, and verification is reset only when it is applied.
  if (restPatch.reference_value_cents !== undefined && restPatch.reference_value_cents !== (currentReference?.reference_value_cents ?? null)) {
    restPatch = { ...restPatch, reference_value_verified_at: null, reference_value_verified_by: null };
  }

  // A5: Gift text written by the business (a draft, or anything applied directly) must be checked / translated by Admin again.
  if (!isAdmin && ['title_nl', 'title_en', 'description_nl', 'description_en', 'offer_conditions_nl', 'offer_conditions_en'].some((f) => f in restPatch)) {
    restPatch = { ...restPatch, translation_checked_at: null, translation_checked_by: null };
  }
  if (Object.keys(restPatch).length === 0) {
    const gift = await getGiftByIdAndLocation(giftId, locationId);
    return { ...gift, pending_change_request: changeRequest };
  }

  const write = (patch) => giftQuery((fields, p) => {
    const scoped = (q) => q.eq('id', giftId).eq('location_id', locationId);
    // only the menu reference was left and its column does not exist yet (before migration 240): nothing to write, read the Gift back
    return (Object.keys(p).length ? scoped(supabaseAdmin.from('gifts').update(p)).select(fields) : scoped(supabaseAdmin.from('gifts').select(fields))).single();
  }, patch);
  let { data, error } = await write(restPatch);
  if (error && /translation_checked/.test(error.message ?? '')) {
    // migration 232 not applied yet: save without the A5 reset
    const { translation_checked_at: _a, translation_checked_by: _b, ...rest } = restPatch;
    ({ data, error } = await write(rest));
  }

  if (error) throw error;
  // #9: a removed / replaced video takes its story slides with it (never a broken slide; a replacement is not added by itself).
  if (restPatch.video_url !== undefined) await pruneRemovedVideoSlides(giftId);
  return { ...data, pending_change_request: changeRequest };
}

// Pre-launch 50-point check #8 fix — deliberate, disclosed call: no other
// "how long does X stay valid" precedent exists anywhere in this codebase
// to anchor this to, so this mirrors the one cadence that DOES already
// exist here — the LG subscription's own yearly billing cycle
// (LG_SUBSCRIPTION_PLANS, both plans renew annually).
const VERIFICATION_VALIDITY_MONTHS = 12;

/**
 * Pre-launch 50-point check #8 ("Later Gifts") — the two escalation
 * conditions the checklist names but which had no real implementation:
 * "unless Business verification expires or Business information
 * materially changes". Returns the reason a later Gift's review should be
 * flagged for the admin as "also re-check the business," or null for the
 * normal, routine case. Deliberately does NOT create a second review
 * workflow (the checklist's own purpose statement warns against
 * "unnecessarily repeating full Business onboarding") — this only tags
 * the SAME `gift_review_requests` row `checkGiftReviewGate` already
 * creates, so admin sees the right context without a parallel process.
 */
async function computeGiftReviewEscalation(partnerId, locationId) {
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('verification_verified_at')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;

  const verifiedAt = partner?.verification_verified_at ? new Date(partner.verification_verified_at) : null;
  const expiryCutoff = new Date();
  expiryCutoff.setMonth(expiryCutoff.getMonth() - VERIFICATION_VALIDITY_MONTHS);
  if (!verifiedAt || verifiedAt < expiryCutoff) return 'verification_expired';

  // The review route now also carries non-material fields; a new description is no reason to escalate a Gift review.
  const { data: activeProfileChange, error: profileChangeErr } = await supabaseAdmin
    .from('location_profile_change_requests')
    .select('id, proposed_fields')
    .eq('location_id', locationId)
    .in('status', ['pending', 'changes_requested'])
    .maybeSingle();
  if (profileChangeErr) throw profileChangeErr;
  if (MATERIAL_LOCATION_FIELDS.some((field) => field in (activeProfileChange?.proposed_fields ?? {}))) return 'material_change_pending';

  return null;
}

const ALLOWED_STATUS_TRANSITIONS = {
  [GIFT_STATUS.DRAFT]:     [GIFT_STATUS.PUBLISHED],
  [GIFT_STATUS.PUBLISHED]: [GIFT_STATUS.PAUSED],
  [GIFT_STATUS.PAUSED]:    [GIFT_STATUS.PUBLISHED],
};

/**
 * TASK 37 (Phase 8, part 4) — the split review model's real gate. Only
 * relevant on a `draft -> published` transition (this Gift's FIRST time
 * ever going live — `gift.status` can only be 'draft' there; `paused ->
 * published` re-uses the SAME already-approved Gift and never re-enters
 * this check, by construction of ALLOWED_STATUS_TRANSITIONS above, which
 * has no edge back to 'draft' from anywhere).
 *
 * Two real exemptions, checked directly against the DB rather than
 * assumed:
 *   1. A business still mid-onboarding (`isOnboardingInProgress`) — the
 *      exact same bypass TASK 35's requireBusinessCapability/
 *      requireActiveSubscription already use, reused here rather than a
 *      parallel check that could drift.
 *   2. The one onboarding Gift itself (`partners.onboarding_gift_id`) —
 *      reviewed as part of the business-level IN_REVIEW step (TASK 36) and
 *      published automatically by TASK 38's payment webhook; it must never
 *      also require a separate gift_review_requests row (that webhook
 *      writes `gifts.status = 'published'` directly, never through this
 *      function, so this exemption is really about a business that's
 *      already LIVE somehow still calling publish on that same Gift again
 *      — a defensive check, not the primary path).
 *
 * @returns {Promise<{ reviewRequestId: string, alreadyPending: boolean }|null>}
 *   non-null means "stop — a review request now exists, do not publish".
 */
async function checkGiftReviewGate(gift, giftId, locationId, targetStatus, actor) {
  const isFirstGoLive = targetStatus === GIFT_STATUS.PUBLISHED && gift.status === GIFT_STATUS.DRAFT;
  // Give Admin (track 02, TASK 3) addition: an ADMIN publishing a gift
  // directly must skip this gate entirely, even though `setGiftStatus` is
  // now also called with a real `actor.partnerId` (needed for the
  // audit_events write, which requires one) — a real, investigated finding,
  // not assumed. This gate exists to route a MERCHANT's own publish
  // attempt through admin review (TASK 37); an admin publishing IS that
  // review being performed, so gating it a second time behind itself would
  // be a real deadlock (a review request nobody merchant-side is watching
  // for), not caution. Every other exemption above already checks a real
  // condition before exempting — this is the same posture for the "actor
  // is admin" case, which those didn't need to consider because no admin
  // caller existed yet when they were written.
  if (!isFirstGoLive || !actor?.partnerId || actor.actorType === ACTOR_TYPE.ADMIN) return null;

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_gift_id')
    .eq('id', actor.partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partner) return null;

  if (partner.onboarding_gift_id === giftId) return null; // the onboarding Gift itself — exempt
  if (await isOnboardingInProgress(actor.partnerId)) return null; // still mid-onboarding — exempt, self-service

  // Pre-launch 50-point check #8 — the two real escalation conditions.
  const escalationReason = await computeGiftReviewEscalation(actor.partnerId, locationId);

  // Idempotency (brief's own explicit ask) — a merchant re-clicking
  // "Publish" on a Gift that already has a pending request must not create
  // a second row; just return the existing one's current state. Refreshes
  // `escalation_reason` on that existing row too — the conditions above
  // can genuinely change AFTER the row was first created (e.g. a material
  // profile-change request lands while a Gift review is already pending),
  // and the admin should see the current, not stale, reason.
  const { data: existing, error: existingErr } = await supabaseAdmin
    .from('gift_review_requests')
    .select('*')
    .eq('gift_id', giftId)
    .eq('status', 'pending')
    .maybeSingle();
  if (existingErr) throw existingErr;
  if (existing) {
    if (existing.escalation_reason !== escalationReason) {
      const { data: refreshed, error: refreshErr } = await supabaseAdmin
        .from('gift_review_requests')
        .update({ escalation_reason: escalationReason })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (refreshErr) throw refreshErr;
      return { reviewRequest: refreshed, alreadyPending: true };
    }
    return { reviewRequest: existing, alreadyPending: true };
  }

  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from('gift_review_requests')
    .insert({ gift_id: giftId, partner_id: actor.partnerId, location_id: locationId, status: 'pending', escalation_reason: escalationReason })
    .select('*')
    .single();
  if (insertErr) throw insertErr;
  return { reviewRequest: inserted, alreadyPending: false };
}

/**
 * Transitions a gift's status, validating both the transition itself and
 * (for draft/paused → published) that the gift is actually publishable —
 * see constants/localgifts.js:validateGiftForPublish.
 *
 * @param {object} [actor] - Audit Logging (Phase 2, TASK 4). { partnerId, actorId, actorType } —
 *   omitted call sites (none currently) simply skip logging; every real
 *   caller (controllers/business.lg.controller.js) passes this through
 *   from req.partner, since `requireOwnedLocation` already confirmed
 *   `locationId` belongs to `actor.partnerId` before this is called.
 * @returns {Promise<{ error: string }|{ gift: object }|{ reviewRequested: true, gift: object, reviewRequest: object, alreadyPending: boolean }>}
 */
export async function setGiftStatus(giftId, locationId, targetStatus, actor) {
  const gift = await getGiftByIdAndLocation(giftId, locationId);
  if (!gift) return { error: 'not_found' };

  const allowedNext = ALLOWED_STATUS_TRANSITIONS[gift.status] ?? [];
  if (!allowedNext.includes(targetStatus)) {
    // Direct user bug fix (2026-09-15, live production report, called
    // "unreadable"): this used to be the raw `Cannot move a gift from
    // "X" to "Y"` string, straight from an internal state-machine check,
    // shown verbatim to the merchant. Most real hits of this branch are
    // the same-status case (re-submitting an already-published gift after
    // an edit — frontend now avoids calling this at all for that case, see
    // gifts/create/preview/page.js's own comment, but this stays readable
    // as a safety net for any other caller/edge case that reaches here).
    const error = gift.status === targetStatus
      ? `This Gift is already ${targetStatus}.`
      : `This Gift can't be moved from "${gift.status}" to "${targetStatus}" directly.`;
    return { error };
  }

  if (targetStatus === GIFT_STATUS.PUBLISHED) {
    const validationError = validateGiftForPublish(gift);
    if (validationError) return { error: validationError };
    // V2.6: a new publication needs a reachable business when its methods need contact, and a provisional prefill reviewed first.
    if (gift.status === GIFT_STATUS.DRAFT) {
      const usageIssue = await usagePublishIssue(gift, locationId);
      if (usageIssue) return { error: usageIssue };
    }
  }

  // Voucher 1.0: a new Offer needs a t.w.v. to go to review. An Offer already live before this rule can still be paused and resumed.
  const isNewOfferPublish = targetStatus === GIFT_STATUS.PUBLISHED && gift.status === GIFT_STATUS.DRAFT && gift.type === GIFT_TYPE.OFFER;
  if (isNewOfferPublish) {
    const referenceIssue = validateReferenceValue(gift.reference_value_cents, gift.price_cents);
    if (referenceIssue) return { error: referenceIssue };
  }

  const reviewGate = await checkGiftReviewGate(gift, giftId, locationId, targetStatus, actor);
  if (reviewGate) {
    // Deliberately does NOT flip gifts.status — it stays 'draft'. This IS
    // the entire visibility mechanism: a Gift under review is invisible on
    // Discover by construction (the same 'draft' status Discover's own
    // eligibility query already excludes), no new gate needed there.
    return { reviewRequested: true, gift, reviewRequest: reviewGate.reviewRequest, alreadyPending: reviewGate.alreadyPending };
  }

  if (isNewOfferPublish && !isReferenceValueVerified(gift)) {
    return { error: 'This Offer cannot be published yet: LocalGifts has to verify its value (t.w.v.) first.' };
  }

  const { data, error } = await giftQuery((fields) => supabaseAdmin
    .from('gifts')
    .update({ status: targetStatus })
    .eq('id', giftId)
    .eq('location_id', locationId)
    .select(fields)
    .single());

  if (error) throw error;

  if (actor) {
    await logAuditEvent({
      partnerId: actor.partnerId,
      entityType: ENTITY_TYPE.GIFT,
      entityId: giftId,
      action: targetStatus === GIFT_STATUS.PUBLISHED ? AUDIT_ACTION.GIFT_PUBLISHED : AUDIT_ACTION.GIFT_PAUSED,
      actorId: actor.actorId,
      actorType: actor.actorType,
      metadata: { from: gift.status, to: targetStatus, location_id: locationId },
    });
  }

  return { gift: data };
}

/**
 * Clones a gift as a new draft — quantity_sold resets, status resets,
 * everything else (pricing, copy, validity, limits) carries over verbatim.
 *
 * @param {object} [actor] - Audit Logging (Phase 2, TASK 4), see setGiftStatus above.
 */
export async function duplicateGift(giftId, locationId, actor) {
  const existing = await getGiftByIdAndLocation(giftId, locationId);
  if (!existing) return null;

  // A verification belongs to one Gift and a copy can be edited, so the copy starts unverified.
  const { id, quantity_sold, status, created_at, updated_at, reference_value_verified_at, ...rest } = existing;

  const { data, error } = await giftQuery((fields, row) => supabaseAdmin
    .from('gifts')
    .insert(row)
    .select(fields)
    .single(), { ...rest, location_id: locationId, status: GIFT_STATUS.DRAFT, quantity_sold: 0 });

  if (error) throw error;

  if (actor) {
    await logAuditEvent({
      partnerId: actor.partnerId,
      entityType: ENTITY_TYPE.GIFT,
      entityId: data.id,
      action: AUDIT_ACTION.GIFT_DUPLICATED,
      actorId: actor.actorId,
      actorType: actor.actorType,
      metadata: { duplicated_from_gift_id: giftId, location_id: locationId },
    });
  }

  return data;
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

/**
 * Merchant dashboard aggregates (brief §8): Sales/Amount, Active Gifts,
 * Recent Sales, Attention Required — scoped to this location only (the
 * admin-side attention feed is the cross-location equivalent, §5.7).
 *
 * Financial integrity fix (Critical Blocker #1): the previous version fetched
 * ALL gift_instances with no status filter, so refunded gifts counted toward
 * total_sales_cents and total_gifts_sold — causing Admin/Business mismatch.
 * Fixed with four clearly-separated financial metrics that mirror the
 * financial chain: Payment → Gift balance → Redemption(s) → Payable → Payout.
 *
 * - payments_received_cents: SUM(price_paid_cents) for non-refunded instances
 *   (money that actually came in and stayed in — refunded money went back out)
 * - refunded_cents: SUM(refunded_amount_cents) for refunded instances
 * - value_redeemed_cents: SUM(amount_cents) from gift_redemptions WHERE
 *   result='success' — the actual value consumed by customers at the venue,
 *   aggregated from the authoritative redemption log (not inferred from status)
 * - total_gifts_sold: count of ALL instances (a refunded sale still happened)
 * - non_refunded_gifts: count excluding refunded (for "active" gift count)
 */
export async function getDashboard(locationId) {
  const [
    financialMetrics,
    { count: activeGiftsCount },
    { data: recentInstances, error: recentErr },
    { count: deliveryFailedCount },
    { count: rejectedRedemptionsCount },
  ] = await Promise.all([
    getCanonicalLgFinancialOverview({ locationId }),
    supabaseAdmin.from('gifts').select('id', { count: 'exact', head: true }).eq('location_id', locationId).eq('status', GIFT_STATUS.PUBLISHED),
    supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, price_paid_cents, is_gift, status, created_at, gift:gifts(title_nl, title_en)')
      .eq('location_id', locationId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabaseAdmin.from('gift_instances').select('id', { count: 'exact', head: true }).eq('location_id', locationId).eq('status', GIFT_INSTANCE_STATUS.DELIVERY_FAILED),
    supabaseAdmin.from('gift_redemptions').select('id', { count: 'exact', head: true }).eq('location_id', locationId).eq('result', 'rejected'),
  ]);

  if (recentErr) throw recentErr;

  return {
    ...financialMetrics,
    active_gifts_count: activeGiftsCount ?? 0,
    recent_sales: recentInstances ?? [],
    attention_required: {
      delivery_failed_count: deliveryFailedCount ?? 0,
      rejected_redemptions_count: rejectedRedemptionsCount ?? 0,
    },
  };
}
