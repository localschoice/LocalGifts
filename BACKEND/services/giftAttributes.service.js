/**
 * services/giftAttributes.service.js
 *
 * Review #20 (Gift Attributes 2.0) — the single place a Gift's attributes are
 * read and written. Attributes live in the Admin-managed taxonomy
 * (`give_taxonomy_items`, groups 'attribute_group' / 'attribute') and are
 * attached to Gifts through `gift_attributes` (migration 177). Business Create/
 * Edit Gift, Admin Gift Detail, the customer Gift Detail and the Store
 * Overview all go through here, so they can never disagree.
 *
 * Every read tolerates the migration not being applied yet (a missing table
 * behaves as "no attributes") so deploy order can never take a page down.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingTable(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message ?? ''));
}

/** Attribute ids currently assigned to one Gift (any state, active or not). */
export async function getAttributeIdsForGift(giftId) {
  const { data, error } = await supabaseAdmin.from('gift_attributes').select('attribute_id').eq('gift_id', giftId);
  if (isMissingTable(error)) return [];
  if (error) throw error;
  return (data ?? []).map((r) => r.attribute_id);
}

/**
 * Checks a list of attribute ids WITHOUT writing: every id must be a real,
 * ACTIVE attribute (or one the Gift already carries). Lets a create/update
 * request reject a bad list before the Gift itself is touched.
 *
 * @returns {Promise<string|null>} an error message, or null when valid
 */
export async function validateAttributeIds(attributeIds, currentIds = []) {
  const wanted = [...new Set((attributeIds ?? []).filter((id) => typeof id === 'string' && id))];
  if (!wanted.every((id) => UUID_RE.test(id))) return 'attribute_ids must be a list of attribute ids';
  if (!wanted.length) return null;
  const { data, error } = await supabaseAdmin.from('give_taxonomy_items').select('id, active, "group"').in('id', wanted);
  if (error) throw error;
  const byId = new Map((data ?? []).map((i) => [i.id, i]));
  const current = new Set(currentIds);
  for (const id of wanted) {
    const item = byId.get(id);
    if (!item || item.group !== 'attribute') return `Unknown attribute "${id}"`;
    if (!item.active && !current.has(id)) return `Attribute "${id}" is inactive`;
  }
  return null;
}

/**
 * Full replace of a Gift's attributes. No maximum (spec #20: "no arbitrary
 * maximum"). Only diffs are written, so unchanged rows keep their history
 * (`created_at`). A new assignment must point at an ACTIVE attribute; one
 * that is already assigned may stay even after being deactivated (archived,
 * never silently dropped).
 *
 * @returns {Promise<{ error?: string, attributeIds?: string[] }>}
 */
export async function setGiftAttributes(giftId, attributeIds) {
  const wanted = [...new Set((attributeIds ?? []).filter((id) => typeof id === 'string' && id))];
  if (!wanted.every((id) => UUID_RE.test(id))) return { error: 'attribute_ids must be a list of attribute ids' };

  const [current, itemsRes] = await Promise.all([
    getAttributeIdsForGift(giftId),
    wanted.length
      ? supabaseAdmin.from('give_taxonomy_items').select('id, active, "group"').in('id', wanted)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (itemsRes.error) throw itemsRes.error;

  const byId = new Map((itemsRes.data ?? []).map((i) => [i.id, i]));
  const currentSet = new Set(current);
  for (const id of wanted) {
    const item = byId.get(id);
    if (!item || item.group !== 'attribute') return { error: `Unknown attribute "${id}"` };
    if (!item.active && !currentSet.has(id)) return { error: `Attribute "${id}" is inactive` };
  }

  const wantedSet = new Set(wanted);
  const toAdd = wanted.filter((id) => !currentSet.has(id));
  const toRemove = current.filter((id) => !wantedSet.has(id));

  if (toRemove.length) {
    const { error } = await supabaseAdmin.from('gift_attributes').delete().eq('gift_id', giftId).in('attribute_id', toRemove);
    if (error) throw error;
  }
  if (toAdd.length) {
    const { error } = await supabaseAdmin.from('gift_attributes').insert(toAdd.map((attribute_id) => ({ gift_id: giftId, attribute_id })));
    if (error) throw error;
  }
  return { attributeIds: wanted };
}

/**
 * The ACTIVE attributes of the given Gifts, grouped by their (active)
 * attribute group, de-duplicated and in Admin order. This is the one
 * aggregation behind both Gift Detail (one Gift) and the Store Overview (all
 * LIVE Gifts of a business), so a Store never needs its own tag list.
 *
 * @param {string[]} giftIds
 * @returns {Promise<Array<{id,system_key,label_nl,label_en,icon_key,display_order,attributes:Array}>>}
 */
export async function getGroupedAttributesForGifts(giftIds) {
  const ids = [...new Set((giftIds ?? []).filter(Boolean))];
  if (!ids.length) return [];

  const { data: links, error: linkErr } = await supabaseAdmin.from('gift_attributes').select('attribute_id').in('gift_id', ids);
  if (isMissingTable(linkErr)) return [];
  if (linkErr) throw linkErr;
  const attributeIds = [...new Set((links ?? []).map((l) => l.attribute_id))];
  if (!attributeIds.length) return [];

  const { data: attrs, error: attrErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('*')
    .in('id', attributeIds)
    .eq('group', 'attribute')
    .eq('active', true);
  if (attrErr) throw attrErr;
  const groupIds = [...new Set((attrs ?? []).map((a) => a.attribute_group_id))];
  if (!groupIds.length) return [];

  const { data: groups, error: groupErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('*')
    .in('id', groupIds)
    .eq('group', 'attribute_group')
    .eq('active', true);
  if (groupErr) throw groupErr;

  return (groups ?? [])
    .map((g) => ({
      id: g.id,
      system_key: g.system_key,
      label_nl: g.label_nl,
      label_en: g.label_en,
      icon_key: g.icon_key,
      display_order: g.display_order,
      attributes: (attrs ?? [])
        .filter((a) => a.attribute_group_id === g.id)
        .map((a) => ({ id: a.id, system_key: a.system_key, label_nl: a.label_nl, label_en: a.label_en, icon_key: a.icon_key, display_order: a.display_order }))
        .sort((a, b) => a.display_order - b.display_order),
    }))
    .sort((a, b) => a.display_order - b.display_order);
}

/** Attribute ids per Gift, for the merchant Gifts list / edit forms. */
export async function getAttributeIdsByGift(giftIds) {
  const ids = [...new Set((giftIds ?? []).filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const { data, error } = await supabaseAdmin.from('gift_attributes').select('gift_id, attribute_id').in('gift_id', ids);
  if (isMissingTable(error)) return map;
  if (error) throw error;
  for (const r of data ?? []) {
    if (!map.has(r.gift_id)) map.set(r.gift_id, []);
    map.get(r.gift_id).push(r.attribute_id);
  }
  return map;
}
