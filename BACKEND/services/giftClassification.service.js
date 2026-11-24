/**
 * services/giftClassification.service.js
 *
 * Client brief "Simplified gift mapping" (27 Oct 2026): ONE Gift classification, written only by Admin.
 *   - categories: the four main categories, at least one per Gift (several allowed)
 *   - moments:    the nine Moments, optional (several allowed)
 *   - interests:  the nine Interests, optional (several allowed); each Interest belongs to ONE category, and a Gift can only carry
 *                 Interests of the categories it has
 * Businesses provide none of this. The data lives in gift_give_category / gift_give_moments / gift_give_interests (migration 199)
 * and is the only Gift classification the matching engine reads.
 *
 * `assertGiftClassified` is the publication guard: a Gift cannot be approved/published without at least one ACTIVE category.
 * Interests and Moments are never required.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';

// gifts.category is the old NOT NULL enum Discover still filters on; it follows the FIRST category Admin picks so the two never disagree.
const LEGACY_CATEGORY_BY_SLUG = { shops: 'shops', 'eat-drink': 'eat_drink', experiences: 'experiences', 'services-care': 'services_care' };

const unique = (a) => [...new Set((Array.isArray(a) ? a : []).filter(Boolean))];

/** Everything Admin can pick from: the 4 categories, the 9 Moments and the Interests (with the category each belongs to). */
export async function getClassificationOptions() {
  const [cats, moments, interests, cuisines, step2] = await Promise.all([
    supabaseAdmin.from('main_categories').select('id, name, name_nl, slug, is_active, sort_order, image_url').order('sort_order'),
    supabaseAdmin.from('give3_moments').select('id, key, code, label_nl, label_en, icon_key, is_self, display_order, active').order('display_order'),
    supabaseAdmin.from('give3_preferences').select('id, key, code, label_nl, label_en, icon_key, is_all, display_order, active, category_id').order('display_order'),
    supabaseAdmin.from('give3_options').select('id, key, label_nl, label_en, display_order, active').eq('kind', 'cuisine').order('display_order'),
    supabaseAdmin.from('give3_options').select('id, kind, key, label_nl, label_en, display_order, active, parent_id').in('kind', [...STEP2_KINDS, 'offer_group']).order('display_order'),
  ]);
  for (const r of [cats, moments, interests, cuisines, step2]) if (r.error) throw r.error;
  return {
    categories: cats.data ?? [],
    moments: moments.data ?? [],
    interests: (interests.data ?? []).filter((i) => !i.is_all), // "Everything" is the customer's default, never assigned to a Gift
    cuisines: cuisines.data ?? [], // client decision 11 Nov: the 16 cuisines, Admin-assigned, only for Eat & Drink Gifts
    // Give Step 2 (migration 218): Met wie?, Aanbod A-D (offers carry their canonical group in parent_id), diet, Locatie & kenmerken
    offer_groups: (step2.data ?? []).filter((o) => o.kind === 'offer_group'),
    step2_options: (step2.data ?? []).filter((o) => o.kind !== 'offer_group'),
  };
}

/** One Gift's classification: ids of its categories / moments / interests. */
export async function getGiftClassification(giftId) {
  const [c, m, i, k, o] = await Promise.all([
    supabaseAdmin.from('gift_give_category').select('category_id').eq('gift_id', giftId),
    supabaseAdmin.from('gift_give_moments').select('moment_id').eq('gift_id', giftId),
    supabaseAdmin.from('gift_give_interests').select('interest_id').eq('gift_id', giftId),
    supabaseAdmin.from('give3_gift_cuisines').select('cuisine_id').eq('gift_id', giftId),
    supabaseAdmin.from('gift_give_options').select('option_id').eq('gift_id', giftId),
  ]);
  for (const r of [c, m, i, k, o]) if (r.error) throw r.error;
  return {
    category_ids: (c.data ?? []).map((r) => r.category_id),
    moment_ids: (m.data ?? []).map((r) => r.moment_id),
    interest_ids: (i.data ?? []).map((r) => r.interest_id),
    cuisine_ids: (k.data ?? []).map((r) => r.cuisine_id),
    option_ids: (o.data ?? []).map((r) => r.option_id),
  };
}

/** @returns {{ ok: true } | { ok: false, reason: 'no_category' | 'category_inactive' }} */
export async function assertGiftClassified(giftId) {
  if (!giftId) return { ok: false, reason: 'no_category' };
  const { data, error } = await supabaseAdmin.from('gift_give_category').select('category_id').eq('gift_id', giftId);
  if (error) throw error;
  if (!data?.length) return { ok: false, reason: 'no_category' };
  const { data: cats, error: cErr } = await supabaseAdmin.from('main_categories').select('id').in('id', data.map((r) => r.category_id)).eq('is_active', true);
  if (cErr) throw cErr;
  if (!cats?.length) return { ok: false, reason: 'category_inactive' };
  return { ok: true };
}

export const CLASSIFICATION_MESSAGE = 'Choose one active category for this Gift before approving it. Interests, moments and cuisines are optional.';

/** The category whose Gifts may carry cuisines and diet options (main_categories.slug). */
export const CUISINE_CATEGORY_SLUG = 'eat-drink';
/** Give Step 2 option kinds Admin confirms per Gift (gift_give_options). */
export const STEP2_KINDS = ['who', 'offer', 'diet', 'environment', 'accessibility', 'facility', 'service'];

/**
 * Replace a Gift's whole classification (atomic RPC). Rejects, rather than silently drops, anything invalid.
 * @returns {{ ok: true, classification } | { ok: false, error: string }}
 */
export async function setGiftClassification(giftId, { categoryIds, momentIds, interestIds, cuisineIds, optionIds }, actorId) {
  const { data: gift, error: gErr } = await supabaseAdmin.from('gifts').select('id, location_id').eq('id', giftId).maybeSingle();
  if (gErr) throw gErr;
  if (!gift) return { ok: false, error: 'gift_not_found' };

  const cats = unique(categoryIds);
  const moms = unique(momentIds);
  const ints = unique(interestIds);
  // Give 1.0 brief section 08 + client decision 11 Nov: Admin assigns EXACTLY ONE primary category per Gift (several used to be allowed).
  if (cats.length > 1) return { ok: false, error: 'one_category_only' };
  const before = await getGiftClassification(giftId);
  const options = await getClassificationOptions();

  const catById = new Map(options.categories.map((c) => [c.id, c]));
  for (const id of cats) {
    const c = catById.get(id);
    if (!c) return { ok: false, error: 'invalid_category' };
    if (!c.is_active && !before.category_ids.includes(id)) return { ok: false, error: 'category_inactive' }; // an already-assigned one may stay
  }
  const momById = new Map(options.moments.map((m) => [m.id, m]));
  for (const id of moms) {
    const m = momById.get(id);
    if (!m) return { ok: false, error: 'invalid_moment' };
    if (!m.active && !before.moment_ids.includes(id)) return { ok: false, error: 'moment_inactive' };
  }
  const intById = new Map(options.interests.map((i) => [i.id, i]));
  for (const id of ints) {
    const i = intById.get(id);
    if (!i) return { ok: false, error: 'invalid_interest' };
    if (!i.active && !before.interest_ids.includes(id)) return { ok: false, error: 'interest_inactive' };
    if (!cats.includes(i.category_id)) return { ok: false, error: 'interest_category_mismatch' }; // an interest needs its category on the Gift
  }
  // Cuisines: only on an Eat & Drink Gift. `undefined` = leave them as they are (older Admin screens do not send them); a Gift moved out of
  // Eat & Drink loses them, so no invisible cuisine filter stays behind.
  const isFood = cats.some((id) => catById.get(id)?.slug === CUISINE_CATEGORY_SLUG);
  let cuis = cuisineIds === undefined ? before.cuisine_ids : unique(cuisineIds);
  if (!isFood) {
    if (cuisineIds !== undefined && cuis.length) return { ok: false, error: 'cuisine_needs_food_category' };
    cuis = [];
  }
  // Step 2 options (Met wie?, Aanbod, diet, Locatie & kenmerken). `undefined` = leave as they are. Diet is part of Eat & Drink only (brief:
  // "Dietary refinements are a subsection of Aanbod -> Eten & drinken"), so it is dropped when the Gift is not Eat & Drink.
  const optById = new Map(options.step2_options.map((o) => [o.id, o]));
  let opts = optionIds === undefined ? before.option_ids : unique(optionIds);
  for (const id of opts) {
    const o = optById.get(id);
    if (!o) return { ok: false, error: 'invalid_option' };
    if (!o.active && !before.option_ids.includes(id)) return { ok: false, error: 'option_inactive' };
  }
  if (!isFood) {
    if (optionIds !== undefined && opts.some((id) => optById.get(id)?.kind === 'diet')) return { ok: false, error: 'diet_needs_food_category' };
    opts = opts.filter((id) => optById.get(id)?.kind !== 'diet');
  }
  const cuiById = new Map(options.cuisines.map((c) => [c.id, c]));
  for (const id of cuis) {
    const c = cuiById.get(id);
    if (!c) return { ok: false, error: 'invalid_cuisine' };
    if (!c.active && !before.cuisine_ids.includes(id)) return { ok: false, error: 'cuisine_inactive' };
  }

  const { error } = await supabaseAdmin.rpc('admin_set_gift_classification', {
    p_gift_id: giftId, p_category_ids: cats, p_moment_ids: moms, p_interest_ids: ints, p_actor: actorId ?? null,
  });
  if (error) throw error;

  const cuisinesChanged = cuis.length !== before.cuisine_ids.length || cuis.some((id) => !before.cuisine_ids.includes(id));
  if (cuisinesChanged) {
    const { error: dErr } = await supabaseAdmin.from('give3_gift_cuisines').delete().eq('gift_id', giftId);
    if (dErr) throw dErr;
    if (cuis.length) {
      const { error: iErr } = await supabaseAdmin.from('give3_gift_cuisines').insert(cuis.map((cuisine_id) => ({ gift_id: giftId, cuisine_id })));
      if (iErr) throw iErr;
    }
  }

  const optionsChanged = opts.length !== before.option_ids.length || opts.some((id) => !before.option_ids.includes(id));
  if (optionsChanged) {
    const { error: dErr } = await supabaseAdmin.from('gift_give_options').delete().eq('gift_id', giftId);
    if (dErr) throw dErr;
    if (opts.length) {
      const { error: iErr } = await supabaseAdmin.from('gift_give_options').insert(opts.map((option_id) => ({ gift_id: giftId, option_id, created_by: actorId ?? null })));
      if (iErr) throw iErr;
    }
  }

  // keep the legacy Discover enum in step with the first category
  const first = catById.get(cats[0]);
  const legacy = first ? LEGACY_CATEGORY_BY_SLUG[first.slug] : null;
  if (legacy) await supabaseAdmin.from('gifts').update({ category: legacy }).eq('id', giftId);

  const { data: loc } = await supabaseAdmin.from('locations').select('partner_id, main_category_id').eq('id', gift.location_id).maybeSingle();
  // A self-registered business has no category of its own any more (client message LG_20 section 2). Its first classified Gift sets one,
  // because the public page, the menu subcategories and new-Gift placeholders read it. Never overwrites a category already set.
  if (first && loc && !loc.main_category_id) {
    const { error: locErr } = await supabaseAdmin.from('locations').update({ main_category_id: first.id, category: first.name }).eq('id', gift.location_id);
    if (locErr) throw locErr;
  }
  if (loc?.partner_id) {
    await logAuditEvent({
      partnerId: loc.partner_id,
      entityType: ENTITY_TYPE.GIFT,
      entityId: giftId,
      action: AUDIT_ACTION.GIFT_CLASSIFIED,
      actorId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { before, after: { category_ids: cats, moment_ids: moms, interest_ids: ints, cuisine_ids: cuis, option_ids: opts } },
    });
  }
  return { ok: true, classification: await getGiftClassification(giftId) };
}
