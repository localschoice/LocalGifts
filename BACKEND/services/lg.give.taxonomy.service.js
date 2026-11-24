/**
 * services/lg.give.taxonomy.service.js
 *
 * Give (track 01) — TASK 1: read-only taxonomy data layer.
 *
 * Loads active Categories (with their active Preferences nested), and
 * active Occasions, for the public `GET /api/lg/give/taxonomy` endpoint.
 * No auth — matches services/lg.public.service.js's own public-read
 * convention (supabaseAdmin, service role bypasses RLS, only active rows
 * are ever exposed at the query level, not filtered after the fact).
 *
 * Scope boundary: read-only. Admin CRUD for this taxonomy (create, edit,
 * activate/deactivate, reorder) is track 02 (Give Admin)'s job — no write
 * functions live here.
 *
 * ── taxonomyVersion ──
 * Functional spec §3 / §9 require a `taxonomyVersion` that invalidates the
 * customer Give flow's result cache whenever taxonomy changes. Simplest
 * correct approach (documented per the task brief's own request, since
 * track 02's future mutation endpoints need to keep bumping the same
 * value): the epoch-millisecond timestamp of the MOST RECENTLY updated
 * give_taxonomy_items row, across ALL rows — active and inactive.
 *
 * Deliberately NOT scoped to `active = true` rows only: deactivating a
 * category is itself a mutation that must invalidate caches (functional
 * spec §3: "Deactivated items do not appear as new choices... A Gift linked
 * to an inactive/missing required category is not Give-eligible until
 * remapped"), but excluding inactive rows from the MAX(updated_at) would
 * make deactivation invisible to the version whenever the deactivated row's
 * own updated_at was already older than every other active row's. Taking
 * the max across every row keeps the version monotonically increasing on
 * ANY mutation (insert, edit, activate, deactivate, reorder), not just ones
 * that happen to touch a still-active row. No new table/column needed —
 * `give_taxonomy_items.updated_at` (already trigger-maintained) is the only
 * input.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIVE_WISHES, GIVE_RELATIONSHIPS } from '../constants/give.js';

/**
 * Review #12 — the wishes Give offers, in display order. Admin-managed rows
 * (`give_taxonomy_items`, group 'wish'); falls back to the original fixed
 * list only if none exist yet (migration 177 not applied), so Give never goes
 * empty. `key` is the stable `system_key` that `gift_give_wishes.wish_key`
 * references.
 */
export async function getActiveWishes() {
  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, label_nl, label_en, icon_key, display_order, updated_at')
    .eq('group', 'wish')
    .eq('active', true)
    .order('display_order', { ascending: true });
  if (error) throw error;
  if (!data?.length) {
    return GIVE_WISHES.map(({ key, label_nl, label_en }, i) => ({ id: null, key, system_key: key, label_nl, label_en, icon_key: null, display_order: i + 1, updated_at: null }));
  }
  return data.map((w) => ({ ...w, key: w.system_key }));
}

export async function getGiveTaxonomy() {
  const [
    { data: mainCats, error: mcError },
    { data: labels, error: lblError },
    { data: occasionsRows, error: occError },
    { data: attributeRows, error: attrError },
    { data: goalRows, error: goalError },
    wishes,
  ] = await Promise.all([
    supabaseAdmin
      .from('main_categories')
      .select('id, name, name_nl, slug, image_url, sort_order, is_active, updated_at')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabaseAdmin
      .from('category_labels')
      .select('id, name, name_nl, main_category_id, image_url, sort_order, is_active, updated_at')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabaseAdmin
      .from('give_taxonomy_items')
      .select('id, system_key, "group", label_nl, label_en, icon_key, display_order, active, updated_at')
      .eq('group', 'occasion')
      .eq('active', true)
      .order('display_order', { ascending: true }),
    // Review #20 — attribute groups + attributes (active only; a deactivated
    // one disappears from every customer surface but keeps its Gift history).
    supabaseAdmin
      .from('give_taxonomy_items')
      .select('*')
      .in('group', ['attribute_group', 'attribute'])
      .eq('active', true)
      .order('display_order', { ascending: true }),
    // #52 Give 2.0 - the 7 goals and their 30 wishes (migration 182), admin-managed like every other group.
    supabaseAdmin
      .from('give_taxonomy_items')
      .select('id, system_key, "group", goal_id, label_nl, label_en, icon_key, display_order, active, updated_at')
      .in('group', ['goal', 'goal_wish'])
      .eq('active', true)
      .order('display_order', { ascending: true }),
    getActiveWishes(),
  ]);

  if (goalError) throw goalError;
  if (mcError) throw mcError;
  if (lblError) throw lblError;
  if (occError) throw occError;
  if (attrError) throw attrError;

  const allRows = [...(mainCats ?? []), ...(labels ?? []), ...(occasionsRows ?? []), ...(attributeRows ?? []), ...(goalRows ?? []), ...wishes];
  const taxonomyVersion = allRows.reduce((max, row) => {
    const ts = new Date(row.updated_at || 0).getTime();
    return Number.isFinite(ts) && ts > max ? ts : max;
  }, 0);

  const slugify = (str) =>
    (str || '')
      .toString()
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');

  const CATEGORY_ICON_MAP = {
    shops: 'shopping-bag',
    groceries: 'shopping-bag',
    eat_drink: 'utensils',
    experiences: 'ticket',
    services_care: 'sparkles',
    services: 'sparkles',
  };

  const categories = (mainCats ?? []).map((cat) => ({
    id: cat.id,
    system_key: cat.slug || slugify(cat.name),
    slug: cat.slug,
    name: cat.name,
    // Pre-launch QA point 36 fix — real, confirmed live bug: this used to
    // hardcode label_nl to the English `name`, so a Dutch-locale customer
    // saw English category/preference text in Give regardless of what an
    // admin set as the real Dutch name via /admin/categories (migration
    // 150 added `name_nl` there, but this read path was never updated to
    // use it). Falls back to `name` only when name_nl is genuinely blank
    // (matches this table's own "never blank" write-side convention).
    label_en: cat.name,
    label_nl: cat.name_nl || cat.name,
    icon_key: CATEGORY_ICON_MAP[cat.slug] || CATEGORY_ICON_MAP[cat.slug?.replace(/-/g, '_')] || 'shopping-bag',
    image_url: cat.image_url || null,
    display_order: cat.sort_order,
    preferences: (labels ?? [])
      .filter((l) => l.main_category_id === cat.id)
      .map((l) => ({
        id: l.id,
        category_id: l.main_category_id,
        system_key: slugify(l.name),
        name: l.name,
        label_en: l.name,
        label_nl: l.name_nl || l.name,
        image_url: l.image_url || null,
        display_order: l.sort_order,
      })),
  }));

  const toPublicOccasionShape = ({ id, system_key, label_nl, label_en, icon_key, display_order }) => ({
    id,
    system_key,
    label_nl,
    label_en,
    icon_key,
    display_order,
  });

  const occasions = (occasionsRows ?? []).map(toPublicOccasionShape);

  const toPublicWishShape = ({ id, key, system_key, label_nl, label_en, icon_key, display_order }) => ({
    id,
    key,
    system_key,
    label_nl,
    label_en,
    icon_key,
    display_order,
  });

  // Review #20 — grouped attributes. Groups with no active attribute are
  // kept (the UI hides empty groups); each attribute carries `show_in_give`
  // so Give can offer only the ones flagged for it while Gift Detail/Store
  // still show every active one.
  const groupRows = (attributeRows ?? []).filter((r) => r.group === 'attribute_group');
  const attribute_groups = groupRows.map((g) => ({
    id: g.id,
    system_key: g.system_key,
    label_nl: g.label_nl,
    label_en: g.label_en,
    icon_key: g.icon_key,
    display_order: g.display_order,
    attributes: (attributeRows ?? [])
      .filter((a) => a.group === 'attribute' && a.attribute_group_id === g.id)
      .map((a) => ({
        id: a.id,
        system_key: a.system_key,
        attribute_group_id: a.attribute_group_id,
        label_nl: a.label_nl,
        label_en: a.label_en,
        icon_key: a.icon_key,
        show_in_give: a.show_in_give !== false,
        display_order: a.display_order,
      })),
  }));

  // #52 Give 2.0 - goals, each with its wishes (admin-managed order).
  const goals = (goalRows ?? [])
    .filter((r) => r.group === 'goal')
    .map((g) => ({
      id: g.id,
      system_key: g.system_key,
      label_nl: g.label_nl,
      label_en: g.label_en,
      icon_key: g.icon_key,
      display_order: g.display_order,
      wishes: (goalRows ?? [])
        .filter((w) => w.group === 'goal_wish' && w.goal_id === g.id)
        .map((w) => ({ id: w.id, system_key: w.system_key, goal_id: w.goal_id, label_nl: w.label_nl, label_en: w.label_en, display_order: w.display_order })),
    }));

  return { categories, occasions, wishes: wishes.map(toPublicWishShape), attribute_groups, goals, relationships: GIVE_RELATIONSHIPS, taxonomyVersion };
}
