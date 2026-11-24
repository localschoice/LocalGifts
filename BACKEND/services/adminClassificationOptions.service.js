/**
 * services/adminClassificationOptions.service.js
 *
 * Admin management of the launch classification options (Simplified gift mapping, 27 Oct 2026): the 4 categories, 9 Moments and
 * 9 Interests. Categories are `main_categories` (already managed by admin.main-categories.service.js); this service adds the same
 * add / edit / activate-deactivate / reorder for Moments (`give3_moments`) and Interests (`give3_preferences`), with NL/EN labels,
 * an icon and a display order. IDs are permanent: nothing is ever deleted (a deactivated option disappears for customers and
 * from new assignments, but Gifts that already carry it keep it), and the customer taxonomy refreshes by itself because its
 * version is the newest `updated_at` over these tables.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

const KINDS = {
  moment: { table: 'give3_moments', select: 'id, key, code, label_nl, label_en, icon_key, is_self, display_order, active' },
  interest: { table: 'give3_preferences', select: 'id, key, code, label_nl, label_en, icon_key, is_all, display_order, active, category_id' },
  // Cuisines (client decision 11 Nov 2026: Admin is the single source of the 16 cuisines). They live in give3_options (kind 'cuisine',
  // under the food refinement value), have no code column, and every read/write is scoped to that kind.
  cuisine: { table: 'give3_options', select: 'id, key, label_nl, label_en, icon_key, display_order, active, parent_id', scope: { kind: 'cuisine' }, noCode: true },
};
// Give Step 2 (migration 218): the same add / edit / translate / reorder / switch-off for every "Specifieke voorkeuren" option. An offering
// belongs to one canonical group A-D (`group_key` on create); its display placement in that group is created with it.
for (const kind of ['who', 'offer', 'diet', 'environment', 'accessibility', 'facility', 'service']) {
  KINDS[kind] = { table: 'give3_options', select: 'id, key, label_nl, label_en, icon_key, display_order, active, parent_id', scope: { kind }, noCode: true };
}
export const STEP2_OPTION_KINDS = ['who', 'offer', 'diet', 'environment', 'accessibility', 'facility', 'service'];

/** A query builder for the kind's table, narrowed to its scope (give3_options holds several kinds). */
const scoped = (cfg, q) => Object.entries(cfg.scope ?? {}).reduce((acc, [k, v]) => acc.eq(k, v), q);

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const slug = (s) => clean(s, 60).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

async function nextCode(kind, table) {
  const { data, error } = await supabaseAdmin.from(table).select('code');
  if (error) throw error;
  const codes = new Set((data ?? []).map((r) => r.code));
  if (kind === 'moment') {
    for (let n = 1; n < 100; n += 1) { const c = `M${String(n).padStart(2, '0')}`; if (!codes.has(c)) return c; }
    throw new Error('no free moment code');
  }
  // interests use upper-case letters only (CHECK ^[A-Z]+$): A, B, ... Z, AA, AB ...
  const name = (i) => { let s = ''; let n = i; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
  for (let i = 0; i < 700; i += 1) { const c = `X${name(i)}`; if (!codes.has(c)) return c; }
  throw new Error('no free interest code');
}

async function validateInterestCategory(categoryId) {
  const { data } = await supabaseAdmin.from('main_categories').select('id').eq('id', categoryId).maybeSingle();
  return !!data;
}

/** @returns {{ ok: true, item } | { ok: false, error }} */
export async function createOption(kind, body, actorId) {
  const cfg = KINDS[kind];
  if (!cfg) return { ok: false, error: 'invalid_kind' };
  const label_en = clean(body.label_en, 80);
  const label_nl = clean(body.label_nl, 80) || label_en;
  if (!label_en) return { ok: false, error: 'label_required' };
  const row = { key: slug(body.key || label_en), label_nl, label_en, icon_key: clean(body.icon_key, 40) || null, active: true, created_by: actorId ?? null, updated_by: actorId ?? null };
  if (!row.key) return { ok: false, error: 'label_required' };
  if (kind === 'interest') {
    if (!body.category_id || !(await validateInterestCategory(body.category_id))) return { ok: false, error: 'category_required' };
    row.category_id = body.category_id;
  }
  if (kind === 'cuisine') {
    const { data: sibling } = await supabaseAdmin.from('give3_options').select('parent_id').eq('kind', 'cuisine').not('parent_id', 'is', null).limit(1).maybeSingle();
    Object.assign(row, cfg.scope, { parent_id: sibling?.parent_id ?? null });
  }
  if (kind === 'offer') {
    const { data: group } = await supabaseAdmin.from('give3_options').select('id').eq('kind', 'offer_group').eq('key', String(body.group_key ?? '')).maybeSingle();
    if (!group) return { ok: false, error: 'group_required' };
    Object.assign(row, cfg.scope, { parent_id: group.id });
  } else if (STEP2_OPTION_KINDS.includes(kind)) {
    Object.assign(row, cfg.scope);
  }
  if (!cfg.noCode) row.code = await nextCode(kind, cfg.table);
  const { data: last } = await scoped(cfg, supabaseAdmin.from(cfg.table).select('display_order')).order('display_order', { ascending: false }).limit(1).maybeSingle();
  row.display_order = (last?.display_order ?? 0) + 1;
  const { data, error } = await supabaseAdmin.from(cfg.table).insert(row).select(cfg.select).single();
  if (error?.code === '23505') return { ok: false, error: 'duplicate' };
  if (error) throw error;
  if (kind === 'offer') {
    const { error: pErr } = await supabaseAdmin.from('give3_offer_placements').insert({ offer_id: data.id, group_id: data.parent_id, display_order: row.display_order });
    if (pErr) throw pErr;
  }
  return { ok: true, item: data };
}

export async function updateOption(kind, id, body, actorId) {
  const cfg = KINDS[kind];
  if (!cfg) return { ok: false, error: 'invalid_kind' };
  const patch = { updated_by: actorId ?? null };
  if (body.label_en !== undefined) { patch.label_en = clean(body.label_en, 80); if (!patch.label_en) return { ok: false, error: 'label_required' }; }
  if (body.label_nl !== undefined) { patch.label_nl = clean(body.label_nl, 80); if (!patch.label_nl) return { ok: false, error: 'label_required' }; }
  if (body.icon_key !== undefined) patch.icon_key = clean(body.icon_key, 40) || null;
  if (kind === 'interest' && body.category_id !== undefined) {
    if (!(await validateInterestCategory(body.category_id))) return { ok: false, error: 'category_required' };
    patch.category_id = body.category_id;
  }
  const { data, error } = await scoped(cfg, supabaseAdmin.from(cfg.table).update(patch).eq('id', id)).select(cfg.select).maybeSingle();
  if (error) throw error;
  return data ? { ok: true, item: data } : { ok: false, error: 'not_found' };
}

export async function toggleOption(kind, id, actorId) {
  const cfg = KINDS[kind];
  if (!cfg) return { ok: false, error: 'invalid_kind' };
  const { data: cur, error: rErr } = await scoped(cfg, supabaseAdmin.from(cfg.table).select('active').eq('id', id)).maybeSingle();
  if (rErr) throw rErr;
  if (!cur) return { ok: false, error: 'not_found' };
  const { data, error } = await supabaseAdmin.from(cfg.table).update({ active: !cur.active, updated_by: actorId ?? null }).eq('id', id).select(cfg.select).single();
  if (error) throw error;
  return { ok: true, item: data };
}

/** `ids` = the option ids in their new order. */
export async function reorderOptions(kind, ids, actorId) {
  const cfg = KINDS[kind];
  if (!cfg || !Array.isArray(ids)) return { ok: false, error: 'invalid_kind' };
  for (const [i, id] of ids.entries()) {
    const { error } = await scoped(cfg, supabaseAdmin.from(cfg.table).update({ display_order: i + 1, updated_by: actorId ?? null }).eq('id', id));
    if (error) throw error;
  }
  return { ok: true };
}

/** How many Gifts carry each option (shown next to it, and a reason to deactivate rather than delete). */
export async function getOptionUsage() {
  const [m, i, c, k, o] = await Promise.all([
    supabaseAdmin.from('gift_give_moments').select('moment_id'),
    supabaseAdmin.from('gift_give_interests').select('interest_id'),
    supabaseAdmin.from('gift_give_category').select('category_id'),
    supabaseAdmin.from('give3_gift_cuisines').select('cuisine_id'),
    supabaseAdmin.from('gift_give_options').select('option_id'),
  ]);
  const tally = (rows, key) => { const o = {}; for (const r of rows ?? []) o[r[key]] = (o[r[key]] ?? 0) + 1; return o; };
  return { moments: tally(m.data, 'moment_id'), interests: tally(i.data, 'interest_id'), categories: tally(c.data, 'category_id'), cuisines: tally(k.data, 'cuisine_id'), options: tally(o.data, 'option_id') };
}
