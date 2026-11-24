/**
 * Gift Reveal V10 (client pack 10 Nov 2026): the occasion copy for recipient page 1/4.
 *
 * Source of truth: the existing Admin-managed Give taxonomy (give_taxonomy_items, group 'occasion') plus its per-occasion reveal copy
 * (give_occasion_reveal, migration 219). Checkout saves the occasion's English label on the intent (`occasion`, unchanged); when the paid
 * Gift is issued, attachOccasionSnapshot() freezes the V10 key and the page-1 copy on gift_instances, so a later Admin edit never changes
 * a Gift already bought. The Reveal reads that snapshot; older Gifts (no snapshot) are resolved from their saved label, with aliases for
 * the legacy labels that have no V10 row, and everything else falls back to the universal `occasion.general`.
 *
 * Page 1 copy never contains anything about the Gift itself (business, value, message), so it is safe on the teaser.
 * Every read tolerates migration 219 not being applied yet: the universal copy below is then used.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export const DEFAULT_OCCASION_KEY = 'occasion.general';

/** Legacy saved labels (lowercased) that have no V10 row of their own. */
const LEGACY_ALIASES = {
  'other occasion': DEFAULT_OCCASION_KEY,
  'another occasion': DEFAULT_OCCASION_KEY,
  'any occasion': DEFAULT_OCCASION_KEY,
  congratulations: DEFAULT_OCCASION_KEY,
  holidays: DEFAULT_OCCASION_KEY,
  anniversary: 'occasion.relatiejubileum',
  love: 'occasion.omdat_ik_van_je_hou',
  'get well': 'occasion.beterschap',
  'get well soon': 'occasion.beterschap',
  birthday: 'occasion.verjaardag',
  'thank you': 'occasion.bedankt',
  thanks: 'occasion.bedankt',
  'just because': 'occasion.zomaar',
  'new start': 'occasion.nieuwe_start',
};

/** Universal copy (V10 occasion.general), used when the tables are missing or a row cannot be found. */
export const FALLBACK_SNAPSHOT = Object.freeze({
  key: DEFAULT_OCCASION_KEY,
  content_version: 0,
  category_key: 'occasion_category.general',
  category: { nl: 'Algemeen', en: 'General' },
  name: { nl: 'Universeel', en: 'Any occasion' },
  icon_asset: '00_general.svg',
  icon_accent: '#E92720',
  icon_background: '#FFF3F2',
  copy: {
    nl: { overline: 'IETS PERSOONLIJKS', headline_black: 'Er wacht iets', headline_accent: 'leuks op je', preview_label: 'SPECIAAL VOOR JOU', preview_text: 'Een klein gebaar. Met aandacht.', icon_alt: 'Hartje' },
    en: { overline: 'SOMETHING PERSONAL', headline_black: 'Something lovely', headline_accent: 'is waiting for you', preview_label: 'JUST FOR YOU', preview_text: 'A little gesture. Made with care.', icon_alt: 'Heart' },
  },
});

const REVEAL_SELECT = 'item_id, reveal_key, category_key, icon_asset, icon_accent, icon_background, copy, shortcut_rank, content_version';

/** All occasion items that have reveal copy, with their category. Inactive items are included (an old Gift may still point at one). */
export async function loadRevealOccasions() {
  const [{ data: reveals, error: rErr }, { data: cats, error: cErr }] = await Promise.all([
    supabaseAdmin.from('give_occasion_reveal').select(REVEAL_SELECT),
    supabaseAdmin.from('give_occasion_categories').select('key, label_nl, label_en, display_order, active'),
  ]);
  if (rErr || cErr || !reveals?.length) return { rows: [], categories: [] };
  const { data: items, error: iErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, label_nl, label_en, display_order, active')
    .eq('group', 'occasion')
    .in('id', reveals.map((r) => r.item_id));
  if (iErr) return { rows: [], categories: [] };
  const itemById = new Map((items ?? []).map((i) => [i.id, i]));
  const catByKey = new Map((cats ?? []).map((c) => [c.key, c]));
  const rows = reveals
    .map((r) => ({ ...r, item: itemById.get(r.item_id), category: catByKey.get(r.category_key) }))
    .filter((r) => r.item);
  return { rows, categories: cats ?? [] };
}

/** The frozen shape stored on gift_instances.occasion_snapshot and sent to the Reveal. */
export function toSnapshot(row) {
  if (!row?.item) return null;
  return {
    key: row.reveal_key,
    content_version: row.content_version ?? 1,
    category_key: row.category_key,
    category: { nl: row.category?.label_nl ?? null, en: row.category?.label_en ?? null },
    name: { nl: row.item.label_nl, en: row.item.label_en },
    icon_asset: row.icon_asset ?? null,
    icon_accent: row.icon_accent ?? null,
    icon_background: row.icon_background ?? null,
    copy: row.copy,
  };
}

/** Finds the row for a saved occasion: the V10 key, then the saved label (NL or EN, active rows first), then a legacy alias, then universal. */
export function findOccasionRow(rows, { key, label } = {}) {
  if (!rows?.length) return null;
  const byKey = (k) => rows.find((r) => r.reveal_key === k) ?? null;
  if (key) {
    const hit = byKey(key);
    if (hit) return hit;
  }
  const norm = String(label ?? '').trim().toLowerCase();
  if (norm) {
    const matches = rows.filter((r) => r.item.label_en?.trim().toLowerCase() === norm || r.item.label_nl?.trim().toLowerCase() === norm);
    const hit = matches.find((r) => r.item.active) ?? matches[0];
    if (hit) return hit;
    if (LEGACY_ALIASES[norm]) return byKey(LEGACY_ALIASES[norm]) ?? byKey(DEFAULT_OCCASION_KEY);
  }
  return byKey(DEFAULT_OCCASION_KEY);
}

/** Page-1 occasion for a gift_instances row ({occasion, occasion_key?, occasion_snapshot?}). Never throws; never null. */
export async function revealOccasionForGift(instance) {
  if (instance?.occasion_snapshot?.copy) return instance.occasion_snapshot;
  try {
    const { rows } = await loadRevealOccasions();
    return toSnapshot(findOccasionRow(rows, { key: instance?.occasion_key, label: instance?.occasion })) ?? FALLBACK_SNAPSHOT;
  } catch {
    return FALLBACK_SNAPSHOT;
  }
}

/** Same as revealOccasionForGift, reading the frozen snapshot by Gift id (kept out of the main reveal select: it may predate migration 219). */
export async function revealOccasionForInstance(instanceId, occasionLabel) {
  let frozen = null;
  try {
    const { data, error } = await supabaseAdmin.from('gift_instances').select('occasion_key, occasion_snapshot').eq('id', instanceId).maybeSingle();
    if (!error) frozen = data;
  } catch { /* column missing: resolve live */ }
  return revealOccasionForGift({ occasion: occasionLabel, occasion_key: frozen?.occasion_key, occasion_snapshot: frozen?.occasion_snapshot });
}

/**
 * Freezes the V10 key + page-1 copy on a just-issued Gift. Best effort and separate from the issuance insert, so a missing column
 * (migration 219 not applied) can never block a paid Gift from being issued; the Reveal then resolves the occasion live.
 */
export async function attachOccasionSnapshot(instanceId, occasionLabel) {
  try {
    const { rows } = await loadRevealOccasions();
    const snapshot = toSnapshot(findOccasionRow(rows, { label: occasionLabel }));
    if (!snapshot) return;
    const { error } = await supabaseAdmin
      .from('gift_instances')
      .update({ occasion_key: snapshot.key, occasion_snapshot: snapshot })
      .eq('id', instanceId)
      .is('occasion_snapshot', null);
    if (error) console.error('[revealOccasion] snapshot not saved (non-fatal):', error.message);
  } catch (err) {
    console.error('[revealOccasion] snapshot failed (non-fatal):', err.message);
  }
}

/** The English label checkout saves when the buyer did not pick an occasion (V10: universal is the default, no click needed). */
export async function defaultOccasionLabel() {
  try {
    const { rows } = await loadRevealOccasions();
    return findOccasionRow(rows, { key: DEFAULT_OCCASION_KEY })?.item.label_en ?? FALLBACK_SNAPSHOT.name.en;
  } catch {
    return FALLBACK_SNAPSHOT.name.en;
  }
}

/** Saves the universal occasion on an intent that has none (pay step) and returns the label. A failed write is logged, not fatal. */
export async function saveDefaultOccasion(intentId) {
  const label = await defaultOccasionLabel();
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update({ occasion: label }).eq('id', intentId).is('occasion', null);
  if (error) console.error('[revealOccasion] default occasion not saved (non-fatal):', error.message);
  return label;
}

/**
 * Public picker data for checkout: active occasions with reveal copy (key, labels, category, icon, shortcut rank) and the categories.
 * `value` is the English label, the value checkout already saves on the intent.
 */
export async function listOccasionPicker() {
  const { rows, categories } = await loadRevealOccasions();
  const occasions = rows
    .filter((r) => r.item.active)
    .sort((a, b) => (a.item.display_order ?? 0) - (b.item.display_order ?? 0))
    .map((r) => ({
      key: r.reveal_key,
      value: r.item.label_en,
      label_nl: r.item.label_nl,
      label_en: r.item.label_en,
      category_key: r.category_key,
      icon_asset: r.icon_asset,
      icon_accent: r.icon_accent,
      icon_background: r.icon_background,
      shortcut_rank: r.shortcut_rank ?? null,
      is_default: r.reveal_key === DEFAULT_OCCASION_KEY,
      // ONE MASTER 13 Nov 2026 R2: the sender's pre-purchase preview renders page 1 from the same Admin copy (no second source).
      copy: r.copy ?? null,
    }));
  return {
    default_key: DEFAULT_OCCASION_KEY,
    occasions,
    categories: categories.filter((c) => c.active).sort((a, b) => a.display_order - b.display_order).map((c) => ({ key: c.key, label_nl: c.label_nl, label_en: c.label_en })),
  };
}
