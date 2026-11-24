/**
 * services/adminGive.gift.service.js
 *
 * Give Admin (track 02) — TASK 3: Gift Detail + Give Settings (spec §5).
 *
 * Real, important scope point (this task's own brief): this view lets
 * Admin correct a Gift's BASE fields (status, sellability-driving
 * quantity_limit, price, validity), not only the new Give taxonomy
 * assignment — spec §5: "Correct the source data; never add a bypassing
 * Show in Give control." Base-field edits and status transitions reuse
 * the EXISTING merchant-facing functions directly
 * (`business.lg.service.js:updateGift`/`setGiftStatus`) rather than a
 * second, parallel gift-mutation path that could drift from the merchant
 * path's own validation (`ALLOWED_STATUS_TRANSITIONS`,
 * `validateGiftForPublish`) — resolving the gift's own `location_id` first,
 * then calling them exactly as the merchant route does. The one real
 * behavioral difference needed for an admin actor (skipping the
 * merchant-onboarding review gate on publish) is made directly in
 * `business.lg.service.js:checkGiftReviewGate` itself, not forked here —
 * see that function's own updated comment for why.
 *
 * Give eligibility is computed by the SAME engine the customer flow and
 * TASK 2's Business Detail both use (`lg.give.service.js:eligibilityReasons`/
 * `fetchGiveCandidateGifts`) — never a second hand-rolled pass.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { updateGift, setGiftStatus } from './business.lg.service.js';
import { fetchGiveCandidateGifts, eligibilityReasons } from './lg.give.service.js';
import { getGiveTaxonomy, getActiveWishes } from './lg.give.taxonomy.service.js';
import { getAttributeIdsForGift } from './giftAttributes.service.js';
import { GIVE_ROUTE, GIVE_BUDGET } from '../constants/give.js';
import { logAuditEvent } from './audit.service.js';
import { assertGiftClassified, CLASSIFICATION_MESSAGE } from './giftClassification.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';
import { enqueueBusinessUpdate, buildDisplayableChanges } from './businessUpdateQueue.service.js';


async function resolveGiftLocation(giftId) {
  const { data: gift, error } = await supabaseAdmin.from('gifts').select('*').eq('id', giftId).maybeSingle();
  if (error) throw error;
  if (!gift) return null;
  const { data: location, error: locError } = await supabaseAdmin.from('locations').select('id, name, active, coordinates, partner_id').eq('id', gift.location_id).maybeSingle();
  if (locError) throw locError;
  return { gift, location };
}

/**
 * Direct user request — a real browse/search entry point into Gift Detail,
 * living inside the Give section's own nav instead of only being reachable
 * via a "Give →" link bolted onto `/admin/lg`'s Gift Templates tab (track
 * 02 TASK 6's own nav-gap fix, now superseded by this). Kept deliberately
 * lean — a directory, not a second Match Preview; the real Gift Detail
 * page already computes the full derived eligibility.
 *
 * @param {{ search?: string, page?: number, limit?: number }} opts
 */
export async function listGifts({ search, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('gifts')
    .select('id, title_en, title_nl, category, status, location:locations(id, name)', { count: 'exact' })
    .order('title_en', { ascending: true })
    .range(from, to);

  if (search) query = query.or(`title_en.ilike.%${search}%,title_nl.ilike.%${search}%`);

  const { data, error, count } = await query;
  if (error) throw error;

  const gifts = (data ?? []).map((g) => ({
    id: g.id,
    title_en: g.title_en,
    title_nl: g.title_nl,
    category: g.category,
    status: g.status,
    business_name: g.location?.name ?? null,
  }));

  return { gifts, page, limit, total: count ?? 0 };
}

/**
 * Full Gift Detail: base fields, derived sellable, current Give Settings
 * (category/preferences/occasions, real ids AND labels), and every
 * applicable eligibility reason code — not just the first.
 */
export async function getGiftDetail(giftId) {
  const resolved = await resolveGiftLocation(giftId);
  if (!resolved) return null;
  const { gift, location } = resolved;

  const [categoryRes, preferencesRes, occasionsRes, wishesRes, goalWishesRes, taxonomy, attributeIds] = await Promise.all([
    supabaseAdmin.from('gift_give_category').select('category_id, give_taxonomy_items(id, system_key, label_nl, label_en)').eq('gift_id', giftId).maybeSingle(),
    supabaseAdmin.from('gift_give_preferences').select('preference_id, give_taxonomy_items(id, system_key, label_nl, label_en, category_id, active)').eq('gift_id', giftId),
    supabaseAdmin.from('gift_give_occasions').select('occasion_id, give_taxonomy_items(id, system_key, label_nl, label_en, active)').eq('gift_id', giftId),
    // Review-doc item 15 — gift_give_wishes (migration 171); wish_key is
    // plain text (no give_taxonomy_items join needed, unlike the three
    // above — see constants/give.js's own comment for why).
    supabaseAdmin.from('gift_give_wishes').select('wish_key').eq('gift_id', giftId),
    supabaseAdmin.from('gift_give_goal_wishes').select('goal_wish_id').eq('gift_id', giftId), // #52 Give 2.0 (migration 182)
    getGiveTaxonomy(), // active-only categories(+preferences)/occasions/wishes/attribute groups — the picker's real option list
    getAttributeIdsForGift(giftId), // Review #20 — central attributes, by stable id
  ]);
  if (categoryRes.error) throw categoryRes.error;
  if (preferencesRes.error) throw preferencesRes.error;
  if (occasionsRes.error) throw occasionsRes.error;
  if (wishesRes.error) throw wishesRes.error;
  if (goalWishesRes.error) throw goalWishesRes.error;

  // Reuses the exact production candidate-row shape + eligibilityReasons()
  // the customer engine and TASK 2's Business Detail both call — this gift
  // filtered out of the full table scan, not a second hand-rolled pass.
  const candidates = await fetchGiveCandidateGifts({ lat: null, lng: null });
  const candidate = candidates.find((c) => c.gift_id === giftId);
  const query = {
    route: GIVE_ROUTE.PLACE, // admin review is business-agnostic of any hypothetical customer location — PLACE route means OUTSIDE_RADIUS can never fire, per this task's own brief
    budget: GIVE_BUDGET.ANY,
    selected_place_id: location.id,
    radius_km: undefined,
    category: null,
    preferences: new Set(),
    occasion: null,
  };
  // A gift not yet mapped to ANY category isn't in `candidates` at all in a
  // way `eligibilityReasons` can directly score (candidate rows still
  // exist regardless of mapping — `fetchGiveCandidateGifts` returns every
  // gift, mapped or not, per its own header comment) — but guard anyway in
  // case a gift was deleted between the two reads (a real, if narrow, race).
  const reasons = candidate ? eligibilityReasons(candidate, query) : ['NOT_FOUND'];

  return {
    id: gift.id,
    location_id: gift.location_id,
    status: gift.status,
    type: gift.type,
    title_nl: gift.title_nl,
    title_en: gift.title_en,
    category: gift.category, // legacy LC 4-value enum (groceries/eat_drink/experiences/services) — required for publish, distinct from Give's own taxonomy category below
    price_cents: gift.price_cents,
    value_cents: gift.value_cents,
    validity_days: gift.validity_days,
    end_date: gift.end_date,
    quantity_limit: gift.quantity_limit,
    quantity_sold: gift.quantity_sold,
    // Gift Wrapped 2.0 (#52 part B): Together eligibility, set by the business and overridable here (via updateBaseFields).
    together_eligible: gift.together_eligible ?? 'unknown',
    together_terms_nl: gift.together_terms_nl ?? null,
    together_terms_en: gift.together_terms_en ?? null,
    together_verified: !!gift.together_verified_at, // only a LocalGifts Admin verifies (Together review / POST /api/admin/wrapped/together-review/:id/verify)
    together_verified_at: gift.together_verified_at ?? null,
    sellable: gift.status === 'published' && (gift.quantity_limit == null || gift.quantity_sold < gift.quantity_limit), // derived — same rule fetchGiveCandidateGifts() computes, not a stored field, never hand-set
    updated_at: gift.updated_at,
    give_settings: {
      category: categoryRes.data ? { id: categoryRes.data.category_id, ...pickLabelFields(categoryRes.data.give_taxonomy_items) } : null,
      preferences: (preferencesRes.data ?? []).map((r) => ({ id: r.preference_id, ...pickLabelFields(r.give_taxonomy_items) })),
      occasions: (occasionsRes.data ?? []).map((r) => ({ id: r.occasion_id, ...pickLabelFields(r.give_taxonomy_items) })),
      wishes: (wishesRes.data ?? []).map((r) => r.wish_key),
      goal_wishes: (goalWishesRes.data ?? []).map((r) => r.goal_wish_id),
      attributes: attributeIds,
    },
    taxonomy_options: taxonomy, // { categories: [{...,preferences:[...]}], occasions: [...] } — active only
    eligibility_reasons: reasons,
    give_eligible: reasons.length === 0,
  };
}

function pickLabelFields(item) {
  if (!item) return {};
  return { system_key: item.system_key, label_nl: item.label_nl, label_en: item.label_en };
}

/**
 * Base-field edits (status/sellability/price/validity/etc, spec §2's own
 * "Admin edits source data" list) — reuses `business.lg.service.js:
 * updateGift()` verbatim, same field whitelist the merchant path uses
 * (`EDITABLE_FIELDS`), no separate admin field list to drift from it.
 *
 * Real, disclosed gap found while building this (stated in the audit
 * action's own comment too): `updateGift()` itself has never logged an
 * audit event on EITHER the merchant or admin path. This task's own audit
 * requirement is scoped to admin's own actions, so the audit write is
 * added HERE, at the admin-service layer — not by editing the shared
 * `updateGift()`, which would also change merchant-side behavior with no
 * task asking for that.
 */
export async function updateBaseFields(giftId, body, actorId) {
  const resolved = await resolveGiftLocation(giftId);
  if (!resolved) return null;
  const { gift: before, location } = resolved;

  const updated = await updateGift(giftId, location.id, body, { isAdmin: true });

  const changedKeys = Object.keys(pickChanged(updated, before));

  await logAuditEvent({
    partnerId: location.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: giftId,
    action: AUDIT_ACTION.GIFT_BASE_FIELDS_UPDATED,
    actorId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { before: pickChanged(before, updated), after: pickChanged(updated, before) },
  });

  // Review-doc item 5 ("Modern Email Templates") E16 "Business Update" —
  // direct user request: queue this edit for the debounced digest email
  // (jobs/lgBusinessUpdateDigest.js) rather than emailing on every single
  // save. Fire-and-forget — enqueueBusinessUpdate already never throws.
  if (location.partner_id && changedKeys.length > 0) {
    enqueueBusinessUpdate({
      partnerId: location.partner_id,
      entityType: 'gift',
      entityId: giftId,
      entityLabel: updated.title_en || updated.title_nl,
      fieldChanges: buildDisplayableChanges(before, updated, changedKeys),
    });
  }

  return updated;
}

// Keeps the audit metadata to just the fields that actually changed —
// same "before/after snapshot" spirit every other logAuditEvent call site
// in this codebase already uses, without dumping every unrelated column.
function pickChanged(a, b) {
  const out = {};
  for (const key of Object.keys(a)) {
    if (a[key] !== b[key]) out[key] = a[key];
  }
  return out;
}

/**
 * Status transitions — reuses `business.lg.service.js:setGiftStatus()`
 * verbatim, including its own real validation (`ALLOWED_STATUS_TRANSITIONS`,
 * `validateGiftForPublish`) and its own audit logging (GIFT_PUBLISHED/
 * GIFT_PAUSED) — not duplicated here. The ONE real behavioral difference
 * an admin actor needs (skip the merchant-onboarding review gate) is
 * implemented directly inside `checkGiftReviewGate` in that file, keyed
 * off `actor.actorType === ACTOR_TYPE.ADMIN` — see that function's own
 * comment.
 */
export async function setStatus(giftId, targetStatus, actorId) {
  const resolved = await resolveGiftLocation(giftId);
  if (!resolved) return { error: 'not_found' };
  const { location } = resolved;

  // Simplified gift mapping: a Gift cannot be published without at least one valid active category.
  if (targetStatus === 'published' && !(await assertGiftClassified(giftId)).ok) return { error: CLASSIFICATION_MESSAGE };

  return setGiftStatus(giftId, location.id, targetStatus, {
    partnerId: location.partner_id,
    actorId,
    actorType: ACTOR_TYPE.ADMIN,
  });
}

/**
 * Occasions — full-set replace, NO cap (this task's own brief: "no cap
 * mentioned in spec — confirm, don't assume a 3-cap here just because
 * preferences has one" — confirmed directly against spec §5/§6, which
 * only ever caps preferences; occasions are "zero or more"). Every id
 * must be an ACTIVE occasion-group item — occasions are global, not
 * category-scoped (spec §6: "Global optional relevance metadata"), so no
 * category-match check here.
 */
export async function setOccasions(giftId, occasionIds, actorId) {
  const resolved = await resolveGiftLocation(giftId);
  if (!resolved) return null;
  const { location } = resolved;

  if (occasionIds.length > 0) {
    const { data: items, error } = await supabaseAdmin
      .from('give_taxonomy_items')
      .select('id, group, active')
      .in('id', occasionIds);
    if (error) throw error;
    const invalid = occasionIds.filter((id) => {
      const item = items.find((i) => i.id === id);
      return !item || item.group !== 'occasion' || !item.active;
    });
    if (invalid.length > 0) {
      return { error: `Invalid occasion(s): ${invalid.join(', ')}` };
    }
  }

  const { data: before } = await supabaseAdmin.from('gift_give_occasions').select('occasion_id').eq('gift_id', giftId);
  await supabaseAdmin.from('gift_give_occasions').delete().eq('gift_id', giftId);
  if (occasionIds.length > 0) {
    const { error } = await supabaseAdmin.from('gift_give_occasions').insert(occasionIds.map((occasion_id) => ({ gift_id: giftId, occasion_id })));
    if (error) throw error;
  }

  await logAuditEvent({
    partnerId: location.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: giftId,
    action: AUDIT_ACTION.GIVE_OCCASIONS_UPDATED,
    actorId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { before: (before ?? []).map((o) => o.occasion_id), after: occasionIds },
  });

  return getGiftDetail(giftId);
}

