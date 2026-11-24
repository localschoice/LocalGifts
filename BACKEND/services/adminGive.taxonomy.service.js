/**
 * services/adminGive.taxonomy.service.js
 *
 * Give Admin (track 02) — TASK 1: the write side of `give_taxonomy_items`
 * (schema/seed/public-read already shipped by track 01's
 * `services/lg.give.taxonomy.service.js` + migration 137_give_taxonomy.sql —
 * this file never duplicates that read logic, it only adds admin CRUD).
 *
 * Structural precedent mirrored deliberately:
 * `services/admin.main-categories.service.js` (list/create/reorder/update/
 * toggle/remove) — same shape, same REST convention. Real differences from
 * that precedent, each a genuine requirement of THIS domain, not invention:
 *   - three groups in one table (category/preference/occasion), not one
 *     flat list — every read/write is group-aware.
 *   - a live reference count per item (spec: the UI needs to grey out/
 *     explain a blocked delete, `main_categories` has no such concept).
 *   - optimistic concurrency on edit only (Part 2 — a genuinely new design,
 *     no existing admin CRUD in this codebase has lost-update protection,
 *     confirmed by reading `main-categories`/`category-labels` directly).
 *   - DB triggers (137_give_taxonomy.sql) already reject a malformed
 *     `category_id`/group pairing — this file relies on those triggers
 *     firing and maps their exceptions to clean 400s in the controller,
 *     rather than re-validating the identical rule here too.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';

/**
 * All items, all groups, active AND inactive — unlike the public
 * `GET /api/lg/give/taxonomy` (track 01), which is active-only (customer
 * Give must never see a deactivated item). Admin needs to see and manage
 * inactive items too (spec §6: activate/deactivate is a toggle, not a
 * one-way hide).
 *
 * Reference count per item: how many `gift_give_category`/
 * `gift_give_preferences`/`gift_give_occasions` rows point at it right now.
 * Computed as 3 separate grouped counts (each join table only ever
 * references its own group, per the DB triggers already enforcing that) and
 * merged onto each item — simpler and no less correct than one big UNION
 * query, and this table is small (dozens of rows, not thousands) so three
 * extra queries cost nothing worth optimizing away.
 */
export async function getAllForAdmin() {
  const [itemsRes, categoryRefs, preferenceRefs, occasionRefs, wishRefs, attributeRefs, goalWishRefs] = await Promise.all([
    supabaseAdmin.from('give_taxonomy_items').select('*').order('group').order('display_order'),
    supabaseAdmin.from('gift_give_category').select('category_id'),
    supabaseAdmin.from('gift_give_preferences').select('preference_id'),
    supabaseAdmin.from('gift_give_occasions').select('occasion_id'),
    supabaseAdmin.from('gift_give_wishes').select('wish_key'),
    supabaseAdmin.from('gift_attributes').select('attribute_id'),
    supabaseAdmin.from('gift_give_goal_wishes').select('goal_wish_id'),
  ]);
  if (itemsRes.error) throw itemsRes.error;
  if (categoryRefs.error) throw categoryRefs.error;
  if (preferenceRefs.error) throw preferenceRefs.error;
  if (occasionRefs.error) throw occasionRefs.error;
  if (wishRefs.error) throw wishRefs.error;
  if (attributeRefs.error) throw attributeRefs.error;
  if (goalWishRefs.error) throw goalWishRefs.error;

  const countBy = (rows, key) => {
    const map = new Map();
    for (const row of rows) map.set(row[key], (map.get(row[key]) ?? 0) + 1);
    return map;
  };
  const categoryCounts = countBy(categoryRefs.data ?? [], 'category_id');
  const preferenceCounts = countBy(preferenceRefs.data ?? [], 'preference_id');
  const occasionCounts = countBy(occasionRefs.data ?? [], 'occasion_id');
  const wishCounts = countBy(wishRefs.data ?? [], 'wish_key'); // wishes are referenced by their stable system_key
  const attributeCounts = countBy(attributeRefs.data ?? [], 'attribute_id');
  const goalWishCounts = countBy(goalWishRefs.data ?? [], 'goal_wish_id');
  // A goal's "references" are the wishes filed under it.
  const goalChildCounts = countBy((itemsRes.data ?? []).filter((i) => i.group === 'goal_wish'), 'goal_id');
  // An attribute GROUP's "references" are the attributes filed under it.
  const groupChildCounts = countBy((itemsRes.data ?? []).filter((i) => i.group === 'attribute'), 'attribute_group_id');

  return (itemsRes.data ?? []).map((item) => {
    const counts = { category: categoryCounts, preference: preferenceCounts, occasion: occasionCounts, attribute: attributeCounts, attribute_group: groupChildCounts, goal_wish: goalWishCounts, goal: goalChildCounts };
    const count = item.group === 'wish' ? wishCounts.get(item.system_key) : counts[item.group]?.get(item.id);
    return { ...item, reference_count: count ?? 0 };
  });
}

/**
 * Create. `system_key` is generated server-side via the existing
 * `generate_give_taxonomy_system_key()` Postgres function (137_give_taxonomy.sql)
 * — never re-derived here. Per that function's own design, a collision is
 * already resolved automatically (a numeric suffix appended) rather than
 * rejected — so there is nothing left for an Admin to interactively
 * "resolve" in the sense of picking between competing keys; the spec's
 * "allow Admin to resolve a collision before save" is satisfied by
 * returning the generated key in the response (`system_key` on the created
 * row) so the frontend can show it to the admin before/after commit, which
 * is the only "resolution" step the function's own auto-suffix design
 * leaves room for. Noted explicitly per this task's own instruction to
 * flag if the spec means something more interactive than this.
 *
 * `category_id` is fixed at creation, not editable afterward (design call,
 * stated here): a Preference's category is a structural fact about which
 * customer-facing screen/filter set it belongs to (spec §5: "Changing
 * category must explicitly clear/remap incompatible preferences after
 * confirmation" — that's about a GIFT's category changing, not a taxonomy
 * Preference silently being reparented to a different Category after gifts
 * already reference it under its original one). If a Preference is filed
 * under the wrong Category, the correct fix is deactivate-and-recreate, not
 * an in-place reparent that would retroactively misrepresent every existing
 * Gift's own category/preference pairing.
 */
export async function create({ group, categoryId, attributeGroupId, goalId, showInGive, labelNl, labelEn, iconKey, displayOrder, actorId }) {
  const { data: keyRow, error: keyError } = await supabaseAdmin.rpc('generate_give_taxonomy_system_key', { p_label: labelEn });
  if (keyError) throw keyError;
  const systemKey = keyRow;

  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .insert({
      system_key: systemKey,
      group,
      category_id: group === 'preference' ? categoryId : null,
      // Review #20 — an attribute is filed under one attribute group; the
      // group is the only thing that may ever hold a "show in Give" choice
      // for its attributes, so it defaults on.
      ...(group === 'attribute' ? { attribute_group_id: attributeGroupId, show_in_give: showInGive !== false } : {}),
      // #52 Give 2.0 - a goal wish is filed under exactly one goal.
      ...(group === 'goal_wish' ? { goal_id: goalId } : {}),
      label_nl: labelNl,
      label_en: labelEn,
      icon_key: iconKey ?? null,
      display_order: displayOrder ?? 0,
      created_by: actorId,
      updated_by: actorId,
    })
    .select()
    .single();
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: data.id,
    action: PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_CREATED,
    actorId,
    metadata: { after: data },
  });

  return { ...data, reference_count: 0 };
}

/**
 * Edit — `label_nl`/`label_en`/`icon_key`/`display_order` only. Never
 * `system_key` (spec §6: "immutable once created/referenced"), never
 * `group`, never `category_id` (see `create()`'s own comment on why).
 *
 * Optimistic concurrency (Part 2, a new design — no existing pattern to
 * reuse, confirmed no admin CRUD in this codebase has lost-update
 * protection today): the caller must send back `expectedUpdatedAt`. If it
 * doesn't match the row's real current `updated_at`, this returns the
 * sentinel `{ conflict: true, current }` rather than writing — the
 * controller turns that into a clean `409` carrying the fresh row, so the
 * UI can show "this was changed since you loaded it" with real current
 * data, not a bare error.
 */
export async function update(id, { labelNl, labelEn, iconKey, displayOrder, showInGive, attributeGroupId, expectedUpdatedAt, actorId }) {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!current) return null;

  if (expectedUpdatedAt && new Date(expectedUpdatedAt).getTime() !== new Date(current.updated_at).getTime()) {
    return { conflict: true, current };
  }

  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .update({
      label_nl: labelNl,
      label_en: labelEn,
      icon_key: iconKey ?? null,
      display_order: displayOrder ?? current.display_order,
      // Review #20 — attributes only: the Give toggle, and moving an
      // attribute to another group (its id, and so every Gift's assignment
      // and history, is untouched).
      ...(current.group === 'attribute' && showInGive !== undefined ? { show_in_give: !!showInGive } : {}),
      ...(current.group === 'attribute' && attributeGroupId ? { attribute_group_id: attributeGroupId } : {}),
      updated_by: actorId,
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: id,
    action: PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_UPDATED,
    actorId,
    metadata: { before: current, after: data },
  });

  return { conflict: false, current: data };
}

/** Activate/deactivate. No server-side confirmation gate (frontend UX concern, per this task's own brief) — but always audited, either direction. */
export async function toggle(id, actorId) {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .update({ active: !current.active, updated_by: actorId })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: id,
    action: data.active ? PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_ACTIVATED : PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_DEACTIVATED,
    actorId,
    metadata: { before: { active: current.active }, after: { active: data.active } },
  });

  return data;
}

/**
 * Reorder — scoped to ONE group at a time (matches `main-categories`' own
 * reorder shape: a flat ids array, sequential `display_order`). A
 * Preference's reorder is naturally scoped to "within its Category" by the
 * caller only ever sending that Category's own preference ids — this
 * function doesn't need to know about categoryId at all, it just applies
 * sequential order to whichever ids it's given, same as main-categories.
 */
export async function reorder(group, ids, actorId) {
  const results = await Promise.all(
    ids.map((id, index) =>
      supabaseAdmin.from('give_taxonomy_items').update({ display_order: index + 1, updated_by: actorId }).eq('id', id).eq('group', group)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: ids[0], // no single "the" entity for a bulk reorder — first id anchors the event, full list lives in metadata
    action: PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_REORDERED,
    actorId,
    metadata: { group, ids },
  });
}

/**
 * Reference count for a single item — used by both the delete-guard below
 * and available standalone if a caller ever needs a fresh count without a
 * full list reload.
 */
async function referenceCount(item) {
  // An attribute group is referenced by the attributes filed under it.
  if (item.group === 'attribute_group') {
    const { count, error } = await supabaseAdmin.from('give_taxonomy_items').select('*', { count: 'exact', head: true }).eq('attribute_group_id', item.id);
    if (error) throw error;
    return count ?? 0;
  }
  // #52 Give 2.0 - a goal is referenced by the wishes filed under it.
  if (item.group === 'goal') {
    const { count, error } = await supabaseAdmin.from('give_taxonomy_items').select('*', { count: 'exact', head: true }).eq('goal_id', item.id);
    if (error) throw error;
    return count ?? 0;
  }
  const table = { category: 'gift_give_category', preference: 'gift_give_preferences', occasion: 'gift_give_occasions', wish: 'gift_give_wishes', attribute: 'gift_attributes', goal_wish: 'gift_give_goal_wishes' }[item.group];
  const column = { category: 'category_id', preference: 'preference_id', occasion: 'occasion_id', wish: 'wish_key', attribute: 'attribute_id', goal_wish: 'goal_wish_id' }[item.group];
  // Wishes are referenced by their stable system_key, everything else by id.
  const value = item.group === 'wish' ? item.system_key : item.id;
  const { count, error } = await supabaseAdmin.from(table).select('*', { count: 'exact', head: true }).eq(column, value);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Review #12 — "reassign": move every Gift tagged with one wish onto
 * another wish (typically right before archiving the first one). Gifts that
 * already carry the target wish just lose the old one. Both ids must be wish
 * rows; ids/system_keys of both stay untouched, only the Gift assignments
 * move, and the move is audited.
 *
 * @returns {Promise<null | { error: string } | { moved: number }>}
 */
export async function reassignWish(fromId, toId, actorId) {
  if (fromId === toId) return { error: 'Choose a different wish to move the Gifts to' };
  const { data: items, error } = await supabaseAdmin.from('give_taxonomy_items').select('*').in('id', [fromId, toId]);
  if (error) throw error;
  const from = (items ?? []).find((i) => i.id === fromId);
  const to = (items ?? []).find((i) => i.id === toId);
  if (!from || !to) return null;
  if (from.group !== 'wish' || to.group !== 'wish') return { error: 'Only wishes can be reassigned' };

  const { data: rows, error: rowsError } = await supabaseAdmin.from('gift_give_wishes').select('gift_id').eq('wish_key', from.system_key);
  if (rowsError) throw rowsError;
  const giftIds = (rows ?? []).map((r) => r.gift_id);
  if (!giftIds.length) return { moved: 0 };

  const { data: alreadyOnTarget, error: targetError } = await supabaseAdmin.from('gift_give_wishes').select('gift_id').eq('wish_key', to.system_key).in('gift_id', giftIds);
  if (targetError) throw targetError;
  const hasTarget = new Set((alreadyOnTarget ?? []).map((r) => r.gift_id));
  const toInsert = giftIds.filter((id) => !hasTarget.has(id)).map((gift_id) => ({ gift_id, wish_key: to.system_key }));

  if (toInsert.length) {
    const { error: insError } = await supabaseAdmin.from('gift_give_wishes').insert(toInsert);
    if (insError) throw insError;
  }
  const { error: delError } = await supabaseAdmin.from('gift_give_wishes').delete().eq('wish_key', from.system_key);
  if (delError) throw delError;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: fromId,
    action: PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_UPDATED,
    actorId,
    metadata: { reassigned_wish: { from: from.system_key, to: to.system_key, gift_count: giftIds.length } },
  });

  return { moved: giftIds.length };
}

/**
 * Delete — spec §6: "Permanently delete only when no current or historical
 * reference exists." Investigated what "historical" adds beyond "current"
 * before implementing this (per this task's own instruction to state the
 * conclusion): `gifts` rows are NEVER hard-deleted anywhere in this
 * codebase (confirmed — grepped every `.from('gifts')...delete()` call
 * site in BACKEND/, the only ones that exist are one-off smoke-test cleanup
 * scripts, not production code paths). Since a join-table row only ever
 * disappears via `ON DELETE CASCADE` from its Gift, and Gifts are never
 * actually deleted in production, a join-table row that exists today is
 * never going to silently vanish behind this check's back — meaning the
 * live reference count IS the complete "current or historical" check in
 * practice, not just the "current" half of it. A past reference is only
 * ever recorded elsewhere as an immutable JSONB snapshot in
 * `give_admin_audit_events`/`audit_events` metadata (this item's id
 * appearing in some other action's `before`/`after` blob) — that is
 * historical DATA ABOUT the item, not a live reference that requires the
 * item to keep existing, and has no FK to it at all. Concluded: the live
 * join-table check below is sufficient; no separate audit-log scan is added.
 */
export async function remove(id, actorId) {
  const { data: item, error: fetchError } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!item) return null;

  const count = await referenceCount(item);
  if (count > 0) {
    return { blocked: true, referenceCount: count };
  }

  const { error } = await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', id);
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_TAXONOMY_ITEM,
    entityId: id,
    action: PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_DELETED,
    actorId,
    metadata: { before: item },
  });

  return { blocked: false };
}
