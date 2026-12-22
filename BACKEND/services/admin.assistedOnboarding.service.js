/**
 * services/admin.assistedOnboarding.service.js
 *
 * Admin-Assisted Onboarding (Review #11) — ONE Admin wizard ON TOP of the
 * existing onboarding system, never a parallel one:
 *   Quick Add -> account/details -> first Gift -> joint review ->
 *   subscription payment -> Admin Confirm Go Live (+ hand over the SAME account).
 *
 * Everything here delegates to the services the self-service flow and the
 * rest of Admin already use, so there is exactly one implementation of each
 * rule:
 *   - Gift create/edit/validation ........ business.lg.service.js (createGift/updateGift, isAdmin)
 *   - Readiness / submit / snapshot ...... business.onboarding.service.js (getOnboardingReadiness/submitForReview)
 *   - Approve ............................ admin.partners.service.js (approveOnboarding — needs phone/in-person verification)
 *   - Material-field lock after approval . business.onboarding.service.js (assertFieldsNotLocked)
 *   - Payout details (admin-verified) .... admin.payouts.service.js (adminUpsertPayoutDetails, real IBAN check)
 *   - Subscription payment ............... lg.subscription.service.js (real Mollie checkout) + the
 *                                          SAME Mollie webhook handler for verification
 *   - Go Live ............................ admin.partners.service.js (confirmGoLive: all 9 guards, atomic RPC)
 *
 * Hard rules: no approval/payment bypass (payment is only ever recognised
 * from Mollie itself), approval + payment alone never mean LIVE (only
 * Confirm Go Live does), no duplicate accounts (duplicate email is refused
 * and points at the existing draft), every change is audited.
 */

import crypto from 'crypto';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { onPlatformAccounts } from '../lib/mollieAccounts.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import {
  submitForReview, getOnboardingReadiness,
  assertFieldsNotLocked, MATERIAL_LOCATION_FIELDS, MATERIAL_GIFT_FIELDS,
} from './business.onboarding.service.js';
import { approveOnboarding } from './admin.partners.service.js';
import { adminUpsertPayoutDetails } from './admin.payouts.service.js';
import { createGift, updateGift } from './business.lg.service.js';
import { MIN_GIFT_VALIDITY_DAYS } from '../constants/localgifts.js';
import { assertGiftClassified, setGiftClassification } from './giftClassification.service.js';
import { getCurrentOffer, presentOffer } from './selectedPartnerOffer.service.js';
import { CONTACT_METHODS, CONTACT_RULES, normalizeContact, normalizeMethods } from './usageContact.service.js';
import { USAGE_OPTIONS } from './business.preferences.service.js';
import { startPlanSelection } from './lg.subscription.service.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';
import { acquireIdempotencyLock } from './webhook.service.js';
import { generateUniqueSlug } from './admin.locations.service.js';
import { assertEmailNotLinkedToAnotherPartner } from './business.team.service.js';
import { resolveNearestCityId } from './cityResolver.service.js';
import { getCategories } from './categories.service.js';
import { hasFiniteCoordinates } from './lg.give.service.js';
import { isValidIban } from '../lib/iban.js';
import {
  GIFT_CATEGORIES, GIFT_TYPE, VALUE_GIFT_DENOMINATIONS_CENTS, GIFT_STATUS,
} from '../constants/localgifts.js';
import { LG_SUBSCRIPTION_PLAN, LG_SUBSCRIPTION_PLANS, getPlanGrossCents } from '../constants/lgSubscriptions.js';
import { KVK_NUMBER_PATTERN } from '../constants/localgifts.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(code, message, status = 400, extra = {}) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  Object.assign(err, extra);
  return err;
}

/** '' / whitespace / undefined / null -> undefined ("not provided"), so autosave never wipes or invents data. */
function provided(v) {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'string') return v.trim() === '' ? undefined : v.trim();
  return v;
}

// ─── Options the wizard offers (real lists, never hardcoded in the UI) ─────

export async function getAssistedOptions() {
  const mainCategories = await getCategories();
  return {
    locationCategories: mainCategories.filter((c) => c.is_active).map((c) => ({ id: c.id, name: c.name })),
    giftCategories: GIFT_CATEGORIES,
    giftTypes: Object.values(GIFT_TYPE),
    valueDenominationsCents: VALUE_GIFT_DENOMINATIONS_CENTS,
    // Selected Partners (client, 22 Dec 2026): guided onboarding offers the Standard annual subscription only (EUR 99 excl. VAT); a
    // personalised price exists only as the Selected Partner offer Admin assigns in Step 4. The old Regular rate is not offered here.
    plans: [{ key: LG_SUBSCRIPTION_PLAN.DAY_ONE, label: 'Standard', price_cents: LG_SUBSCRIPTION_PLANS[LG_SUBSCRIPTION_PLAN.DAY_ONE].price_cents, total_cents: getPlanGrossCents(LG_SUBSCRIPTION_PLAN.DAY_ONE) }],
  };
}

// ─── Resume step ───────────────────────────────────────────────────────────

/**
 * Exact step (1-6) a draft resumes at. Derived from REAL state, never stored:
 *   1 Quick Add  (no business yet)         2 Details  (location incomplete / no coordinates)
 *   3 First Gift (gift or payout incomplete) 4 Joint review (ready to submit + approve, or in review)
 *   5 Subscription (approved, awaiting payment)  6 Go live & handover (paid, or live)
 */
export function deriveResumeStep({ partner, readiness }) {
  if (!partner) return 1;
  const status = partner.onboarding_status;
  if (status === 'live' || status === 'paid_awaiting_activation') return 6;
  if (status === 'approved_awaiting_payment') return 5;
  if (status === 'in_review') return 4;
  if (!readiness?.location || !readiness.locationComplete || !hasFiniteCoordinates(readiness.location.coordinates)) return 2;
  if (!readiness.giftComplete || !readiness.payoutComplete) return 3;
  return 4;
}

// ─── Draft list / detail ───────────────────────────────────────────────────

/**
 * Not-yet-live businesses the admin can resume. "Skip incomplete drafts" in
 * the UI only ever hides this list to start a new business — it never
 * deletes or alters a draft.
 */
export async function listIncompleteDrafts() {
  const { data: partners, error } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, locale, onboarding_status, created_at, phone_verified, in_person_verified, profile_id')
    .in('onboarding_status', ['draft', 'changes_required', 'in_review', 'approved_awaiting_payment', 'paid_awaiting_activation', 'live'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  // A live business stays in this list only while its owner has no login yet, so the
  // hand-over invite can be (re)sent from here.
  const open = (partners ?? []).filter((p) => p.onboarding_status !== 'live' || !p.profile_id);
  if (!open.length) return { drafts: [] };

  const drafts = await Promise.all(open.map(async (p) => {
    const readiness = await getOnboardingReadiness(p.id).catch(() => null);
    return {
      id: p.id,
      name: p.name,
      email: p.email,
      locale: p.locale || 'nl',
      onboarding_status: p.onboarding_status,
      created_at: p.created_at,
      phone_verified: p.phone_verified,
      in_person_verified: p.in_person_verified,
      handed_over: !!p.profile_id,
      location: readiness?.location ? { id: readiness.location.id, name: readiness.location.name, address: readiness.location.address, category: readiness.location.category } : null,
      gift: readiness?.gift ? { id: readiness.gift.id, title_nl: readiness.gift.title_nl, title_en: readiness.gift.title_en, price_cents: readiness.gift.price_cents } : null,
      currentStep: deriveResumeStep({ partner: p, readiness }),
    };
  }));
  return { drafts };
}

/** Everything the wizard needs to prefill ANY step after a reload or when switching drafts. */
export async function getDraftDetails(partnerId) {
  const { data: partner, error } = await supabaseAdmin.from('partners').select('*').eq('id', partnerId).maybeSingle();
  if (error) throw error;
  if (!partner) throw fail('not_found', 'Partner not found', 404);

  const [readiness, { data: payout }, { data: subscription }, { data: attempts }, { data: reviews }, offer] = await Promise.all([
    getOnboardingReadiness(partnerId),
    supabaseAdmin.from('partner_payout_details').select('account_holder_name, iban, bank_name, verification_status').eq('partner_id', partnerId).maybeSingle(),
    supabaseAdmin.from('lg_subscriptions').select('status, plan_type, price_cents, current_period_end').eq('partner_id', partnerId).maybeSingle(),
    supabaseAdmin.from('lg_subscription_attempts').select('status, plan_type, created_at').eq('partner_id', partnerId).order('created_at', { ascending: false }).limit(1),
    supabaseAdmin.from('partner_onboarding_reviews').select('revision, status, created_at').eq('partner_id', partnerId).order('revision', { ascending: false }),
    getCurrentOffer(partnerId).then(presentOffer),
  ]);

  return {
    partner,
    location: readiness.location,
    gift: readiness.gift,
    payout: payout ?? null,
    subscription: subscription ?? null,
    latestPaymentAttempt: attempts?.[0] ?? null,
    offer, // the offer Step 5 charges (assigned at approval); null = Standard
    reviews: reviews ?? [],
    readiness: {
      locationComplete: readiness.locationComplete, locationIssue: readiness.locationIssue,
      giftCount: readiness.giftCount, giftComplete: readiness.giftComplete, giftIssue: readiness.giftIssue,
      payoutComplete: readiness.payoutComplete, payoutIssue: readiness.payoutIssue,
    },
    currentStep: deriveResumeStep({ partner, readiness }),
  };
}

// ─── Save (Quick Add + autosave + audited corrections) ─────────────────────

async function resolveLocationCategory(name) {
  const mainCategories = await getCategories();
  const match = mainCategories.find((c) => c.is_active && c.name === name);
  if (!match) throw fail('invalid_category', 'Choose one of the business categories offered.', 422);
  return match;
}

function normalizeCoordinates(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw fail('invalid_coordinates', 'Pick a valid point on the map.', 422);
  }
  return { lat, lng };
}

function buildContact(existing, { phone, contactName }) {
  const base = existing && typeof existing === 'object' ? { ...existing } : {};
  if (phone !== undefined) base.phone = phone;
  if (contactName !== undefined) base.contact_name = contactName;
  return Object.keys(base).length ? base : null;
}

async function createAssistedBusiness({ adminId, partner, location }) {
  const name = provided(partner.name);
  const email = provided(partner.email)?.toLowerCase();
  if (!name) throw fail('name_required', 'Business name is required.', 400);
  if (!email || !EMAIL_RE.test(email)) throw fail('invalid_email', 'A valid contact email is required.', 400);

  // No duplicate accounts/businesses: the same email can't be (a) another
  // draft, (b) an owner/team member of any business.
  const { data: dupe } = await supabaseAdmin.from('partners').select('id, name, onboarding_status').ilike('email', email).maybeSingle();
  if (dupe) {
    throw fail('partner_exists', `A business with this email already exists ("${dupe.name}"). Resume it instead of creating a duplicate.`, 409, { existingPartnerId: dupe.id });
  }
  try {
    await assertEmailNotLinkedToAnotherPartner(email);
  } catch (err) {
    throw fail('email_in_use', err.message || 'This email is already linked to another business.', 409);
  }

  const category = await resolveLocationCategory(provided(location.category));
  const locale = partner.locale === 'en' ? 'en' : 'nl';

  const { data: newPartner, error: pErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name, email, locale,
      onboarding_status: 'draft',
      referral_code: nanoid(10),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
    })
    .select('id')
    .single();
  if (pErr) throw pErr;
  const partnerId = newPartner.id;

  // Same location shape a self-registered business gets (registerBusiness).
  const { data: newLoc, error: lErr } = await supabaseAdmin
    .from('locations')
    .insert({
      partner_id: partnerId,
      name,
      slug: await generateUniqueSlug(name),
      category: category.name,
      main_category_id: category.id,
      description_nl: '',
      description_en: '',
      address: null,
      coordinates: null,
      contact: buildContact(null, { phone: provided(location.phone), contactName: provided(location.contact_name) }),
      active: false,                 // never discoverable until Confirm Go Live
      order_active: false,
      book_active: false,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select('id')
    .single();
  if (lErr) {
    await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    throw lErr;
  }

  await supabaseAdmin.from('lg_notification_preferences').insert({ partner_id: partnerId, locale }).then(() => {}, () => {});

  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PARTNER, entityId: partnerId,
    action: AUDIT_ACTION.PARTNER_CREATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN,
    metadata: { viaAssistedOnboarding: true, name, email },
  });
  return partnerId;
}

function diff(before, patch) {
  const b = {}; const a = {};
  for (const [k, v] of Object.entries(patch)) {
    if (JSON.stringify(before?.[k] ?? null) !== JSON.stringify(v ?? null)) { b[k] = before?.[k] ?? null; a[k] = v ?? null; }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

/** Step 3 usage methods: known values only, canonical order; empty = not set (null). */
function assistedUsageOptions(raw) {
  if (raw === null || (Array.isArray(raw) && raw.length === 0)) return null;
  if (!Array.isArray(raw) || raw.some((v) => !USAGE_OPTIONS.includes(v))) {
    throw fail('usage_options_invalid', `usage_options must be a list of: ${USAGE_OPTIONS.join(', ')}`, 400);
  }
  return normalizeMethods(raw);
}

/**
 * Gebruik & Contact V2.6: the first Gift needs at least one usage method and, for each selected In de zaak / Afhalen, an answer to
 * "Is vooraf contact nodig?". Checked when the Admin submits the application (Step 4), same answers the merchant's Gift Maker requires.
 */
export function assertFirstGiftUsage(gift) {
  const methods = normalizeMethods(gift?.usage_options);
  if (!methods.length) throw fail('usage_options_required', 'Select at least one option for this Gift ("How can this Gift be used?").', 400);
  const rules = gift?.usage_contact && typeof gift.usage_contact === 'object' ? gift.usage_contact : {};
  const missing = CONTACT_METHODS.filter((m) => methods.includes(m) && !CONTACT_RULES.includes(rules[m]));
  if (missing.length) throw fail('usage_contact_required', 'Answer "Do customers need to get in touch first?" for On site and Pickup.', 400, { methods: missing });
}

/**
 * Creates (Quick Add) or updates (autosave / correction) a draft. Idempotent
 * and partial-friendly: blank fields are "not provided" — nothing is wiped
 * and nothing is invented (no default price, no placeholder text).
 */
export async function saveDraft({ adminId, partnerId, partner = {}, location = {}, gift = {}, payout = {} }) {
  let pId = partnerId;
  if (!pId) pId = await createAssistedBusiness({ adminId, partner, location });

  const { data: current, error: curErr } = await supabaseAdmin.from('partners').select('*').eq('id', pId).maybeSingle();
  if (curErr) throw curErr;
  if (!current) throw fail('not_found', 'Partner not found', 404);
  if (current.onboarding_status === 'live') throw fail('already_live', 'This business is already live — edit it from Business Detail.', 409);

  // ── partner-level
  const partnerPatch = {};
  if (provided(partner.name) !== undefined) partnerPatch.name = provided(partner.name);
  if (partner.locale === 'nl' || partner.locale === 'en') partnerPatch.locale = partner.locale;
  const newEmail = provided(partner.email)?.toLowerCase();
  if (newEmail !== undefined && newEmail !== (current.email ?? '').toLowerCase()) {
    if (!EMAIL_RE.test(newEmail)) throw fail('invalid_email', 'A valid contact email is required.', 400);
    if (current.profile_id) throw fail('already_handed_over', 'The merchant already has a login on this email — it can no longer be changed here.', 409);
    const { data: dupe } = await supabaseAdmin.from('partners').select('id').ilike('email', newEmail).neq('id', pId).maybeSingle();
    if (dupe) throw fail('partner_exists', 'Another business already uses this email.', 409, { existingPartnerId: dupe.id });
    try { await assertEmailNotLinkedToAnotherPartner(newEmail, { excludePartnerId: pId }); } catch (err) { throw fail('email_in_use', err.message, 409); }
    partnerPatch.email = newEmail;
  }
  if (Object.keys(partnerPatch).length) {
    const d = diff(current, partnerPatch);
    if (d.changed) {
      const { error } = await supabaseAdmin.from('partners').update(partnerPatch).eq('id', pId);
      if (error) throw error;
      await logAuditEvent({ partnerId: pId, entityType: ENTITY_TYPE.PARTNER, entityId: pId, action: AUDIT_ACTION.PARTNER_UPDATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { before: d.before, after: d.after, viaAssistedOnboarding: true } });
    }
  }

  // ── location
  const { data: loc } = await supabaseAdmin.from('locations').select('*').eq('partner_id', pId).maybeSingle();
  if (!loc) throw fail('no_location', 'This draft has no location row.', 409);

  const locPatch = {};
  if (provided(location.name) !== undefined) locPatch.name = provided(location.name);
  if (provided(location.address) !== undefined) locPatch.address = provided(location.address);
  if (location.kvk_number !== undefined) {
    const kvk = String(location.kvk_number ?? '').replace(/\s/g, '');
    if (kvk && !KVK_NUMBER_PATTERN.test(kvk)) throw fail('invalid_kvk_number', 'The KVK number must be exactly 8 digits.', 400);
    locPatch.kvk_number = kvk || null;
  }
  if (location.description_nl !== undefined) locPatch.description_nl = String(location.description_nl ?? '').trim();
  if (location.description_en !== undefined) locPatch.description_en = String(location.description_en ?? '').trim();
  if (location.website !== undefined) locPatch.website = provided(location.website) ?? null;
  if (provided(location.category) !== undefined) {
    const cat = await resolveLocationCategory(provided(location.category));
    locPatch.category = cat.name;
    locPatch.main_category_id = cat.id;
  }
  const coords = normalizeCoordinates(location.coordinates);
  if (coords !== undefined && coords !== null) {
    locPatch.coordinates = coords;
    locPatch.city_id = await resolveNearestCityId(coords.lat, coords.lng);
  }
  if (location.phone !== undefined || location.contact_name !== undefined) {
    locPatch.contact = buildContact(loc.contact, { phone: provided(location.phone), contactName: provided(location.contact_name) });
  }
  if (Object.keys(locPatch).length) {
    // After approval these are locked (same rule as the merchant): the
    // approved snapshot must be what goes live. Non-material edits still pass.
    try { assertFieldsNotLocked(current.onboarding_status, locPatch, MATERIAL_LOCATION_FIELDS); }
    catch (err) { throw fail('locked_after_approval', 'Business details are locked after approval. Use "Request changes" to reopen the review first.', 409); }
    const d = diff(loc, locPatch);
    if (d.changed) {
      const { error } = await supabaseAdmin.from('locations').update(locPatch).eq('id', loc.id);
      if (error) throw error;
      await logAuditEvent({ partnerId: pId, entityType: ENTITY_TYPE.LOCATION, entityId: loc.id, action: AUDIT_ACTION.LOCATION_FIELDS_UPDATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { before: d.before, after: d.after, viaAssistedOnboarding: true } });
    }
  }

  // ── first Gift (real createGift/updateGift — real category/denomination validation)
  let savedGift = null;
  const giftFields = {};
  for (const k of ['title_nl', 'title_en', 'description_nl', 'description_en', 'offer_conditions_nl', 'offer_conditions_en', 'image_url']) {
    if (gift[k] !== undefined) giftFields[k] = typeof gift[k] === 'string' ? gift[k].trim() : gift[k];
  }
  for (const k of ['category', 'type']) if (provided(gift[k]) !== undefined) giftFields[k] = provided(gift[k]);
  for (const k of ['price_cents', 'value_cents', 'validity_days']) {
    const v = provided(gift[k]);
    if (v !== undefined) giftFields[k] = Number(v);
  }
  // Gebruik & Contact V2.6 (Step 3): how the first Gift can be used + "Is vooraf contact nodig?" for In de zaak / Afhalen, saved on this
  // Gift only (never copied to the business defaults here). Boxes start unchecked: nothing is prefilled. Admin may pick any known method
  // (the Uitvoering restriction applies to the business itself, applyUsageOptions isAdmin). Autosave may hold a half-answered step;
  // submitAndApprove requires the complete answer.
  const usageFields = {};
  if (gift.usage_options !== undefined) usageFields.usage_options = assistedUsageOptions(gift.usage_options);
  if (gift.usage_contact !== undefined) {
    if (gift.usage_contact !== null && (typeof gift.usage_contact !== 'object' || Array.isArray(gift.usage_contact))) throw fail('usage_contact_invalid', 'usage_contact must be an object.', 400);
    usageFields.usage_contact = gift.usage_contact;
  }
  for (const k of ['usage_instructions_nl', 'usage_instructions_en']) {
    if (gift[k] !== undefined) usageFields[k] = typeof gift[k] === 'string' ? (gift[k].trim() || null) : null;
  }
  const hasUsage = Object.keys(usageFields).length > 0;

  if (Object.keys(giftFields).length || hasUsage) {
    const { data: candidates } = await supabaseAdmin.from('gifts').select('*').eq('location_id', loc.id).in('status', [GIFT_STATUS.DRAFT, GIFT_STATUS.PUBLISHED, GIFT_STATUS.PAUSED]);
    if ((candidates?.length ?? 0) > 1) throw fail('multiple_gifts', 'This business has more than one Gift — only one can be submitted with the application.', 409);
    const existing = candidates?.[0] ?? null;
    // Client report 21 Dec 2026: guided onboarding stuck at Step 3 because the Admin form sent 365 days, below the 24-month
    // minimum every Gift must meet (same rule as regular Gift creation). Apply the regular default automatically: a missing or
    // too-short period (including drafts saved before this fix) becomes the standard 24 months.
    const currentValidity = giftFields.validity_days ?? existing?.validity_days ?? null;
    if (currentValidity == null || currentValidity < MIN_GIFT_VALIDITY_DAYS) giftFields.validity_days = MIN_GIFT_VALIDITY_DAYS;

    if (hasUsage) {
      // Only the selected methods keep a rule (same normalisation updateGift applies), so an unchanged answer is not logged as a change.
      const methods = normalizeMethods(usageFields.usage_options !== undefined ? usageFields.usage_options : existing?.usage_options);
      if (usageFields.usage_contact !== undefined) usageFields.usage_contact = normalizeContact(methods, usageFields.usage_contact, { strict: false });
      else if (usageFields.usage_options !== undefined && existing?.usage_contact) usageFields.usage_contact = normalizeContact(methods, existing.usage_contact, { strict: false });
    }

    if (existing) {
      Object.assign(giftFields, usageFields);
      try { assertFieldsNotLocked(current.onboarding_status, giftFields, MATERIAL_GIFT_FIELDS); }
      catch (err) { throw fail('locked_after_approval', 'The first Gift is locked after approval. Use "Request changes" to reopen the review first.', 409); }
      const d = diff(existing, giftFields);
      if (d.changed) {
        savedGift = await updateGift(existing.id, loc.id, giftFields, { isAdmin: true });
        await logAuditEvent({ partnerId: pId, entityType: ENTITY_TYPE.GIFT, entityId: existing.id, action: AUDIT_ACTION.GIFT_BASE_FIELDS_UPDATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { before: d.before, after: d.after, viaAssistedOnboarding: true } });
      } else {
        savedGift = existing;
      }
    } else if (giftFields.category && giftFields.type && giftFields.price_cents > 0 && (giftFields.title_nl || giftFields.title_en)) {
      // Only created once the minimum a Gift row needs is really present —
      // never with an invented price/title just to have a row.
      savedGift = await createGift(loc.id, giftFields);
      // The usage answers go through updateGift as Admin: createGift checks them against the business's own Uitvoering preferences,
      // which bind the business, not Admin.
      if (hasUsage) savedGift = await updateGift(savedGift.id, loc.id, usageFields, { isAdmin: true });
      // Race guard: two concurrent saves (autosave + a step button) can both see
      // "no Gift yet" and both create one. Converge on the earliest row: a later
      // duplicate is removed and its (equal-or-newer) fields are applied to the keeper.
      const { data: afterCreate } = await supabaseAdmin.from('gifts').select('id, created_at').eq('location_id', loc.id)
        .in('status', [GIFT_STATUS.DRAFT, GIFT_STATUS.PUBLISHED, GIFT_STATUS.PAUSED])
        .order('created_at', { ascending: true }).order('id', { ascending: true });
      if ((afterCreate?.length ?? 0) > 1 && afterCreate[0].id !== savedGift.id) {
        await supabaseAdmin.from('gifts').delete().eq('id', savedGift.id).eq('status', GIFT_STATUS.DRAFT);
        savedGift = await updateGift(afterCreate[0].id, loc.id, { ...giftFields, ...usageFields }, { isAdmin: true });
      }
      await logAuditEvent({ partnerId: pId, entityType: ENTITY_TYPE.GIFT, entityId: savedGift.id, action: AUDIT_ACTION.GIFT_BASE_FIELDS_UPDATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { created: true, viaAssistedOnboarding: true } });
    }
    if (savedGift) await supabaseAdmin.from('partners').update({ onboarding_gift_id: savedGift.id }).eq('id', pId).in('onboarding_status', ['draft', 'changes_required']);
  }

  // ── payout (admin-entered = admin-verified, real IBAN check, audited by the shared function)
  let savedPayout = null;
  if (provided(payout.account_holder_name) || provided(payout.iban) || provided(payout.bank_name)) {
    if (provided(payout.account_holder_name) && provided(payout.iban) && provided(payout.bank_name)) {
      savedPayout = await adminUpsertPayoutDetails(pId, adminId, {
        accountHolderName: provided(payout.account_holder_name), iban: provided(payout.iban), bankName: provided(payout.bank_name),
      });
    } else if (provided(payout.iban) && !isValidIban(provided(payout.iban))) {
      throw fail('invalid_iban', 'Please enter a valid IBAN.', 400);
    }
    // a partially typed payout form is simply not saved yet (autosave-friendly)
  }

  const detail = await getDraftDetails(pId);
  return { partnerId: pId, ...detail, savedGift, savedPayout };
}

// ─── Joint review: submit + approve ────────────────────────────────────────

/**
 * Submits the business + first Gift together and approves them. The
 * verification checks must be EXPLICITLY confirmed by the admin (the same
 * requirement approveOnboarding enforces for the self-service queue) — they
 * are never defaulted to true.
 */
/**
 * Approval needs the first Gift classified (one active Admin category, `assertGiftClassified`). In guided onboarding the Admin already
 * picks that category in Step 3 (gifts.category, e.g. eat_drink), so it is applied as the Gift's classification here (main_categories
 * slug eat-drink). Only when the Gift has no classification yet: an existing one (set on the review page) is never replaced.
 */
async function classifyFirstGiftFromWizard(partnerId, adminId) {
  const { data: partner } = await supabaseAdmin.from('partners').select('onboarding_gift_id').eq('id', partnerId).maybeSingle();
  const giftId = partner?.onboarding_gift_id;
  if (!giftId || (await assertGiftClassified(giftId)).ok) return;
  const { data: gift } = await supabaseAdmin.from('gifts').select('category').eq('id', giftId).maybeSingle();
  if (!gift?.category) return;
  const { data: cat } = await supabaseAdmin.from('main_categories').select('id').eq('slug', String(gift.category).replace(/_/g, '-')).eq('is_active', true).maybeSingle();
  if (!cat) return; // no matching active category: approval reports gift_not_classified as before
  const res = await setGiftClassification(giftId, { categoryIds: [cat.id], momentIds: [], interestIds: [] }, adminId);
  if (!res.ok) throw fail(res.error, `Could not classify the first Gift: ${res.error}`, 400);
}

export async function submitAndApprove({ adminId, partnerId, verification = {}, corrections = null, translationsConfirmed = false, offer = null }) {
  if (corrections) await saveDraft({ adminId, partnerId, ...corrections });

  if (verification.phone_verified !== true && verification.in_person_verified !== true) {
    throw fail('not_verified', 'Confirm at least one verification (phone or in person) before approving.', 400);
  }

  const { data: partner, error } = await supabaseAdmin.from('partners').select('onboarding_status, onboarding_gift_id').eq('id', partnerId).maybeSingle();
  if (error) throw error;
  if (!partner) throw fail('not_found', 'Partner not found', 404);

  // Gebruik & Contact V2.6: the first Gift's usage methods + contact answers must be complete before it is submitted (an application
  // already in review keeps its submitted answers). No first Gift yet: submitForReview reports that as before.
  if (['draft', 'changes_required'].includes(partner.onboarding_status) && partner.onboarding_gift_id) {
    let { data: firstGift, error: giftErr } = await supabaseAdmin.from('gifts').select('id, usage_options, usage_contact').eq('id', partner.onboarding_gift_id).maybeSingle();
    if (giftErr && (giftErr.code === '42703' || /column .* does not exist/i.test(giftErr.message ?? ''))) {
      // migration 271 not applied yet: only the methods can be checked
      ({ data: firstGift, error: giftErr } = await supabaseAdmin.from('gifts').select('id, usage_options').eq('id', partner.onboarding_gift_id).maybeSingle());
      if (firstGift) firstGift = { ...firstGift, usage_contact: Object.fromEntries(CONTACT_METHODS.map((m) => [m, 'none'])) };
    }
    if (giftErr) throw giftErr;
    if (firstGift) assertFirstGiftUsage(firstGift);
  }

  await supabaseAdmin.from('partners').update({
    phone_verified: verification.phone_verified === true,
    in_person_verified: verification.in_person_verified === true,
    verification_note: provided(verification.verification_note) ?? null,
    verification_verified_at: new Date().toISOString(),
  }).eq('id', partnerId);

  if (['draft', 'changes_required'].includes(partner.onboarding_status)) {
    // Same submit the merchant's own button runs — enforces location + Gift readiness, snapshots the revision.
    await submitForReview(partnerId, { actorId: adminId, actorType: ACTOR_TYPE.ADMIN });
  }

  await classifyFirstGiftFromWizard(partnerId, adminId);

  // A5: the Admin confirms the NL / EN Gift text in Step 4, same rule as the review page. The Partner offer is chosen in Step 4 like on
  // the review page; nothing chosen = Standard (never an automatic discount).
  const result = await approveOnboarding(partnerId, adminId, { translationsConfirmed, offer });
  if (result.error) throw fail(result.error, result.error === 'invalid_offer' ? 'Choose Standard or 3, 6 or 9 free months.' : `Could not approve: ${result.error}`, 400);

  const { data: updated } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
  return { onboarding_status: updated.onboarding_status };
}

// ─── Subscription payment ──────────────────────────────────────────────────

/** A real Mollie checkout link at the real plan price. */
export async function generatePaymentLink({ partnerId, planType, returnOrigin, termsAccepted = false }) {
  // Only Standard (day_one, EUR 99) or the assigned Selected Partner offer can be charged here; startPlanSelection picks the offer.
  if (planType && planType !== LG_SUBSCRIPTION_PLAN.DAY_ONE) throw fail('plan_not_offered', 'Guided onboarding offers the Standard subscription only.', 400);
  // After paying, Mollie sends the payer back to the Admin wizard (not the merchant app) so the
  // admin who is onboarding lands on the same screen they started from; `returned=1` makes the
  // wizard check the payment status straight away.
  const base = returnOrigin || process.env.ADMIN_APP_URL || 'http://localhost:3000';
  const redirectUrl = `${base.replace(/\/+$/, '')}/lg-admin/onboarding/assisted?partnerId=${partnerId}&step=5&returned=1`;
  return startPlanSelection({ partnerId, planType: LG_SUBSCRIPTION_PLAN.DAY_ONE, redirectUrl, termsAccepted: termsAccepted === true });
}

/**
 * "Verify payment" never lets an admin ASSERT that a payment happened. It
 * asks Mollie for the real status of this business's payment attempts and,
 * if one is genuinely paid, runs the exact webhook handler Mollie itself
 * would have (idempotently). The result is `paid_awaiting_activation` —
 * never `live`; only Confirm Go Live does that.
 */
export async function verifySubscriptionPayment({ adminId, partnerId }) {
  const { data: partner, error } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  if (error) throw error;
  if (!partner) throw fail('not_found', 'Partner not found', 404);
  if (partner.onboarding_status === 'paid_awaiting_activation' || partner.onboarding_status === 'live') {
    return { onboarding_status: partner.onboarding_status, paid: true, alreadyRecorded: true };
  }
  if (partner.onboarding_status !== 'approved_awaiting_payment') {
    throw fail('invalid_status', `Payment can only be verified after approval (current status: ${partner.onboarding_status}).`, 409);
  }

  const { data: attempts } = await supabaseAdmin
    .from('lg_subscription_attempts')
    .select('mollie_payment_id, status')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false });
  if (!attempts?.length) throw fail('no_payment_attempt', 'No payment link has been created for this business yet.', 409);

  let latestStatus = null;
  for (const attempt of attempts) {
    // Mollie Connect: the attempt may be on the LocalGifts platform account (after the switch-over) or the old one.
    let paymentAccount = null;
    const payment = await onPlatformAccounts(async (client, account) => {
      const p = await client.payments.get(attempt.mollie_payment_id);
      paymentAccount = { client, params: {}, account };
      return p;
    });
    latestStatus = latestStatus ?? payment.status;
    if (payment.status !== 'paid') continue;
    // Same idempotency lock the real webhook takes — if Mollie's webhook
    // already processed this payment, nothing runs twice.
    if (await acquireIdempotencyLock(attempt.mollie_payment_id, 'paid')) {
      await handleLgSubscriptionWebhook({ status: 'paid', metadata: payment.metadata, molliePaymentId: attempt.mollie_payment_id, mollie: paymentAccount });
    }
    await logAuditEvent({
      partnerId, entityType: ENTITY_TYPE.SUBSCRIPTION, entityId: partnerId, action: AUDIT_ACTION.SUBSCRIPTION_STARTED,
      actorId: adminId, actorType: ACTOR_TYPE.ADMIN,
      metadata: { verifiedViaMollie: true, molliePaymentId: attempt.mollie_payment_id, viaAssistedOnboarding: true },
    });
    const { data: after } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
    return { onboarding_status: after.onboarding_status, paid: true };
  }
  return { onboarding_status: partner.onboarding_status, paid: false, mollieStatus: latestStatus };
}

// ─── Hand over the SAME account ────────────────────────────────────────────

/**
 * Issues the standard partner invite (same set-password mechanism Admin ->
 * Partners already uses) so the merchant takes over THIS account — no new
 * business/account is created. Refused once the merchant already has a login.
 */
export async function handoverAccount({ adminId, partnerId, email: correctedEmail }) {
  const { data: partner, error } = await supabaseAdmin.from('partners').select('id, name, email, locale, profile_id').eq('id', partnerId).maybeSingle();
  if (error) throw error;
  if (!partner) throw fail('not_found', 'Partner not found', 404);
  if (partner.profile_id) throw fail('already_handed_over', 'The merchant already has a login for this business.', 409);

  // The invite went to a wrong address? Correct it here (same duplicate rules as Quick Add).
  const newEmail = provided(correctedEmail)?.toLowerCase();
  if (newEmail && newEmail !== (partner.email ?? '').toLowerCase()) {
    if (!EMAIL_RE.test(newEmail)) throw fail('invalid_email', 'A valid contact email is required.', 400);
    const { data: dupe } = await supabaseAdmin.from('partners').select('id').ilike('email', newEmail).neq('id', partnerId).maybeSingle();
    if (dupe) throw fail('partner_exists', 'Another business already uses this email.', 409, { existingPartnerId: dupe.id });
    try { await assertEmailNotLinkedToAnotherPartner(newEmail, { excludePartnerId: partnerId }); } catch (err) { throw fail('email_in_use', err.message, 409); }
    const { error: emailErr } = await supabaseAdmin.from('partners').update({ email: newEmail }).eq('id', partnerId);
    if (emailErr) throw emailErr;
    await logAuditEvent({ partnerId, entityType: ENTITY_TYPE.PARTNER, entityId: partnerId, action: AUDIT_ACTION.PARTNER_UPDATED, actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { before: { email: partner.email }, after: { email: newEmail }, viaAssistedOnboarding: true, reason: 'handover email correction' } });
    partner.email = newEmail;
  }

  // Only the newest link should work: close any earlier unused invites for this business.
  await supabaseAdmin.from('partner_invites').update({ expires_at: new Date().toISOString() }).eq('partner_id', partnerId).is('used_at', null);

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error: inviteErr } = await supabaseAdmin.from('partner_invites').insert({ partner_id: partnerId, token_hash: tokenHash, expires_at: expiresAt });
  if (inviteErr) throw inviteErr;

  // LocalGifts-only: the set-password page is the LG business app's, and the email is the LG one.
  const locale = partner.locale === 'en' ? 'en' : 'nl';
  const lgBase = (process.env.LG_BUSINESS_APP_URL || process.env.LG_FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const inviteLink = `${lgBase}/business/set-password?token=${token}&locale=${locale}`;
  let emailSent = false;
  try {
    const { sendLgBusinessHandoverEmail } = await import('../lib/email.js');
    await sendLgBusinessHandoverEmail({ to: partner.email, ownerName: partner.name, businessName: partner.name, setPasswordUrl: inviteLink, locale });
    emailSent = true;
  } catch (err) {
    console.warn('[assistedOnboarding] hand-over email failed (link still returned to the admin):', err.message);
  }

  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PARTNER, entityId: partnerId, action: AUDIT_ACTION.PARTNER_INVITED,
    actorId: adminId, actorType: ACTOR_TYPE.ADMIN, metadata: { emailSent, email: partner.email, viaAssistedOnboarding: true },
  });

  return { inviteLink, expiresAt, emailSent, message: emailSent ? 'Invite emailed to the merchant.' : 'Invite created — email delivery failed, share the link manually.' };
}
