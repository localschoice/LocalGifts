/**
 * services/adminOccasionReveal.service.js
 *
 * Gift Reveal V10: Admin edits each occasion's Reveal page-1 copy (give_occasion_reveal, migration 219) from the SAME Taxonomy screen
 * that already adds/renames/reorders/disables the occasions themselves (give_taxonomy_items, group 'occasion'). No second taxonomy:
 * this file only reads/writes the per-occasion reveal row; the occasion item stays owned by adminGive.taxonomy.service.js.
 *
 * Same conventions as that service: optimistic concurrency via `expected_updated_at` (409 sentinel carrying the fresh row), every
 * write audited into give_admin_audit_events. `reveal_key` is generated on the first save of an occasion that has no reveal row yet
 * and never changes afterwards (paid Gifts freeze it in gift_instances.occasion_key). `content_version` is bumped by the DB trigger.
 * Both reads and writes tolerate migration 219 not being applied: GET flags `migration_pending`, PUT returns the sentinel.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';

export const COPY_TEXT_FIELDS = ['overline', 'headline_black', 'headline_accent', 'preview_label', 'preview_text'];
export const COPY_LOCALES = ['nl', 'en'];
const TEXT_MAX = 80;
const ALT_MAX = 120;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const ICON_RE = /^[A-Za-z0-9_.-]+\.svg$/;
const REVEAL_SELECT = 'item_id, reveal_key, category_key, icon_asset, icon_accent, icon_background, copy, shortcut_rank, content_version, updated_at';

/** Postgres "relation does not exist" / PostgREST "table not in schema cache": migration 219 not applied. */
export function isMissingTable(error) {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message ?? '');
}

/** Immutable reveal key for an occasion item: its system_key if already a V10 key, else 'occasion.' + a slug of it. */
export function revealKeyFor(systemKey) {
  const raw = String(systemKey ?? '').trim().toLowerCase();
  if (/^occasion\.[a-z0-9_]+$/.test(raw)) return raw;
  const slug = raw.replace(/^occasion\./, '').replace(/[^a-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  return `occasion.${slug || 'item'}`;
}

/**
 * Pure validator for the PUT body. Returns { ok: true, value } with trimmed/normalised fields, or { ok: false, errors } where errors
 * maps a field path (e.g. 'copy.nl.overline') to a code. Item/category existence is checked by the caller (needs the DB).
 */
export function validateRevealInput(body) {
  const errors = {};
  const b = body ?? {};

  const category_key = typeof b.category_key === 'string' ? b.category_key.trim() : '';
  if (!category_key) errors.category_key = 'required';

  const optional = (field, re) => {
    const v = b[field];
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string' || !re.test(v.trim())) { errors[field] = 'invalid'; return null; }
    return v.trim();
  };
  const icon_asset = optional('icon_asset', ICON_RE);
  const icon_accent = optional('icon_accent', COLOR_RE);
  const icon_background = optional('icon_background', COLOR_RE);

  let shortcut_rank = null;
  if (b.shortcut_rank !== undefined && b.shortcut_rank !== null && b.shortcut_rank !== '') {
    const n = Number(b.shortcut_rank);
    if (!Number.isInteger(n) || n < 1 || n > 12) errors.shortcut_rank = 'invalid';
    else shortcut_rank = n;
  }

  const copy = {};
  const rawCopy = b.copy && typeof b.copy === 'object' && !Array.isArray(b.copy) ? b.copy : null;
  if (!rawCopy) errors.copy = 'required';
  for (const locale of COPY_LOCALES) {
    const src = rawCopy?.[locale];
    if (rawCopy && (!src || typeof src !== 'object' || Array.isArray(src))) { errors[`copy.${locale}`] = 'required'; continue; }
    if (!src) continue;
    const out = {};
    for (const field of COPY_TEXT_FIELDS) {
      const v = typeof src[field] === 'string' ? src[field].trim() : '';
      if (!v) errors[`copy.${locale}.${field}`] = 'required';
      else if (v.length > TEXT_MAX) errors[`copy.${locale}.${field}`] = 'too_long';
      else out[field] = v;
    }
    if (src.icon_alt !== undefined && src.icon_alt !== null) {
      if (typeof src.icon_alt !== 'string') errors[`copy.${locale}.icon_alt`] = 'invalid';
      else {
        const alt = src.icon_alt.trim();
        if (alt.length > ALT_MAX) errors[`copy.${locale}.icon_alt`] = 'too_long';
        else if (alt) out.icon_alt = alt;
      }
    }
    copy[locale] = out;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { category_key, icon_asset, icon_accent, icon_background, copy, shortcut_rank } };
}

/** Every occasion item (active and inactive), its reveal row or null, the categories and the icon filenames in use. */
export async function listOccasionReveal() {
  const { data: items, error: iErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, label_nl, label_en, active, display_order')
    .eq('group', 'occasion')
    .order('display_order');
  if (iErr) throw iErr;

  const [revealRes, catRes] = await Promise.all([
    supabaseAdmin.from('give_occasion_reveal').select(REVEAL_SELECT),
    supabaseAdmin.from('give_occasion_categories').select('key, label_nl, label_en, display_order, active').order('display_order'),
  ]);
  const pending = isMissingTable(revealRes.error) || isMissingTable(catRes.error);
  if (!pending) {
    if (revealRes.error) throw revealRes.error;
    if (catRes.error) throw catRes.error;
  }
  const reveals = pending ? [] : (revealRes.data ?? []);
  const byItem = new Map(reveals.map((r) => [r.item_id, r]));

  const sorted = [...(items ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  const out = {
    categories: pending ? [] : [...(catRes.data ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
    items: sorted.map((i) => {
      const r = byItem.get(i.id);
      return {
        item_id: i.id,
        system_key: i.system_key,
        label_nl: i.label_nl,
        label_en: i.label_en,
        active: i.active,
        display_order: i.display_order,
        reveal: r
          ? {
            reveal_key: r.reveal_key, category_key: r.category_key, icon_asset: r.icon_asset, icon_accent: r.icon_accent,
            icon_background: r.icon_background, copy: r.copy, shortcut_rank: r.shortcut_rank, content_version: r.content_version,
            updated_at: r.updated_at,
          }
          : null,
      };
    }),
    icons: [...new Set(reveals.map((r) => r.icon_asset).filter(Boolean))].sort(),
  };
  if (pending) out.migration_pending = true;
  return out;
}

/**
 * Create-or-update one occasion's reveal row. Returns one of:
 *   { notFound: true } | { migrationPending: true } | { invalid: errors } | { conflict: true, current } | { current }
 */
export async function saveOccasionReveal(itemId, body, actorId) {
  const check = validateRevealInput(body);
  if (!check.ok) return { invalid: check.errors };
  const input = check.value;

  const { data: item, error: iErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, group')
    .eq('id', itemId)
    .maybeSingle();
  if (iErr) throw iErr;
  if (!item || item.group !== 'occasion') return { notFound: true };

  const { data: existing, error: rErr } = await supabaseAdmin.from('give_occasion_reveal').select(REVEAL_SELECT).eq('item_id', itemId).maybeSingle();
  if (isMissingTable(rErr)) return { migrationPending: true };
  if (rErr) throw rErr;

  const { data: category, error: cErr } = await supabaseAdmin.from('give_occasion_categories').select('key').eq('key', input.category_key).maybeSingle();
  if (isMissingTable(cErr)) return { migrationPending: true };
  if (cErr) throw cErr;
  if (!category) return { invalid: { category_key: 'unknown' } };

  const expected = body?.expected_updated_at ?? null;
  if (existing && (!expected || new Date(expected).getTime() !== new Date(existing.updated_at).getTime())) {
    return { conflict: true, current: existing };
  }

  const fields = { ...input, updated_by: actorId ?? null };
  let saved;
  if (existing) {
    const { data, error } = await supabaseAdmin.from('give_occasion_reveal').update(fields).eq('item_id', itemId).select(REVEAL_SELECT).single();
    if (error) throw error;
    saved = data;
  } else {
    // First save of an occasion created in Admin after migration 219: pick a reveal key no other row uses.
    const base = revealKeyFor(item.system_key);
    const { data: taken, error: tErr } = await supabaseAdmin.from('give_occasion_reveal').select('reveal_key');
    if (tErr) throw tErr;
    const used = new Set((taken ?? []).map((r) => r.reveal_key));
    let revealKey = base;
    for (let n = 2; used.has(revealKey); n += 1) revealKey = `${base}_${n}`;
    const { data, error } = await supabaseAdmin
      .from('give_occasion_reveal')
      .insert({ item_id: itemId, reveal_key: revealKey, ...fields })
      .select(REVEAL_SELECT)
      .single();
    if (error) {
      if (error.code === '23505') return { conflict: true, current: null };
      throw error;
    }
    saved = data;
  }

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIVE_OCCASION_REVEAL,
    entityId: itemId,
    action: existing ? PLATFORM_AUDIT_ACTION.OCCASION_REVEAL_UPDATED : PLATFORM_AUDIT_ACTION.OCCASION_REVEAL_CREATED,
    actorId,
    metadata: { before: existing ?? null, after: saved },
  });

  return { current: saved };
}
