/**
 * LocalGifts for Kids, phase 0 (client handoff V2.0 of 7 Dec 2026, client answers of 10 Dec 2026, migration 270).
 *
 * One platform, two worlds. This service decides what the Kids world may show, server-side, so every catalogue endpoint can
 * enforce it (a hidden button is not a safety control):
 *   - the global switch and region threshold (site_settings key 'kids'; default OFF);
 *   - per region: areas.kids_mode 'auto' | 'on' | 'off' (client: threshold configurable and manually overridable by Admin);
 *   - per Gift: gift_kids_reviews. Only review_status 'approved' counts. child_use_suitable = a child may get / use it
 *     (Home, Discover, Stories); display_safe = may be shown to a child as a Gift for an adult (Give). The shared tags only
 *     suggest candidates; Admin approval is always required (client 10 Dec, point 5). Missing / uncertain = not in Kids.
 *
 * Nothing is cached: an Admin change (approve, reject, region off, global off) applies to the next request on every surface.
 * Before migration 270 is applied every read answers "Kids off", so the regular app is never affected.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';
import { currentKidsViewer } from '../lib/kidsViewer.js';

export const KIDS_SETTING_KEY = 'kids';
// enabled = Kids is switched on; public = open to everyone (client 28 Dec 2026: Kids stays publicly off, preview_emails can see it).
export const DEFAULT_KIDS_SETTINGS = Object.freeze({ enabled: false, public: false, preview_emails: [], min_gifts: 15, min_businesses: 5 });
export const KIDS_PREVIEW_MAX = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const KIDS_REGION_MODES = ['auto', 'on', 'off'];
export const KIDS_REVIEW_STATUSES = ['approved', 'rejected', 'uncertain'];
export const KIDS_AGE_BANDS = ['0-3', '4-6', '7-9', '10-12', '13-17'];
export const KIDS_SUPERVISION = ['none', 'recommended', 'required'];
export const KIDS_INDOOR_OUTDOOR = ['indoor', 'outdoor'];
export const KIDS_ACTIVITIES = ['adventure', 'create', 'party', 'animals', 'treats', 'play', 'learn', 'together'];
/** 'child' = a child's own use (Discover, Home, Stories, Gift page); 'display' = shown to a child as a Gift for an adult (Give). */
export const KIDS_USE = { CHILD: 'child', DISPLAY: 'display' };

// Shared tags that suggest a Gift may suit Kids (never enough on their own).
const SUGGEST_OPTION_KEYS = [['who', 'with_children'], ['who', 'for_family'], ['facility', 'child_friendly']];
const SUGGEST_ATTRIBUTE_KEYS = ['attr_with_kids', 'attr_for_family'];
// site_settings and areas have no row id the audit table can use for the global setting.
const SETTINGS_AUDIT_ENTITY_ID = '00000000-0000-4000-8000-000000000270';

const missingSchema = (error) => error && (['42P01', '42703', 'PGRST205', 'PGRST204'].includes(error.code)
  || /does not exist|schema cache/i.test(error.message ?? ''));

// ── settings ─────────────────────────────────────────────────────────────────

export function normaliseKidsSettings(value) {
  const v = value && typeof value === 'object' ? value : {};
  const int = (x, d, min, max) => (Number.isInteger(Number(x)) && Number(x) >= min && Number(x) <= max ? Number(x) : d);
  const emails = Array.isArray(v.preview_emails) ? v.preview_emails : [];
  return {
    enabled: v.enabled === true,
    public: v.public === true,
    preview_emails: [...new Set(emails.map((e) => String(e ?? '').trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, KIDS_PREVIEW_MAX),
    min_gifts: int(v.min_gifts, DEFAULT_KIDS_SETTINGS.min_gifts, 0, 1000),
    min_businesses: int(v.min_businesses, DEFAULT_KIDS_SETTINGS.min_businesses, 0, 1000),
  };
}

export async function getKidsSettings() {
  const { data, error } = await supabaseAdmin.from('site_settings').select('value, updated_at, updated_by').eq('key', KIDS_SETTING_KEY).maybeSingle();
  if (error) throw error;
  return { ...normaliseKidsSettings(data?.value), updated_at: data?.updated_at ?? null, updated_by: data?.updated_by ?? null };
}

/**
 * May the current viewer (lib/kidsViewer.js) see Kids? Kids on AND (public, or the viewer is on the Admin preview list, or a child-mode
 * request). Outside a Kids request the viewer is anonymous, so only a public Kids counts there.
 */
export function kidsOpenFor(settings, viewer = currentKidsViewer()) {
  if (!settings?.enabled) return false;
  if (settings.public || viewer?.child) return true;
  return !!viewer?.email && (settings.preview_emails ?? []).includes(String(viewer.email).toLowerCase());
}

/** Turning Kids ON (or public) needs `confirm: true`: Kids must never go public by a retried or half-built request. */
export async function saveKidsSettings(input, admin) {
  const before = await getKidsSettings();
  const next = normaliseKidsSettings({ ...before, ...input });
  for (const k of ['min_gifts', 'min_businesses']) {
    if (input?.[k] !== undefined && next[k] !== Number(input[k])) return { error: 'invalid_threshold', status: 400 };
  }
  if (input?.preview_emails !== undefined && (!Array.isArray(input.preview_emails) || input.preview_emails.length > KIDS_PREVIEW_MAX
    || input.preview_emails.some((e) => !EMAIL_RE.test(String(e ?? '').trim())))) return { error: 'invalid_preview_emails', status: 400 };
  if (((next.enabled && !before.enabled) || (next.public && !before.public)) && input?.confirm !== true) return { error: 'confirmation_required', status: 400 };
  const { error } = await supabaseAdmin.from('site_settings')
    .upsert({ key: KIDS_SETTING_KEY, value: { enabled: next.enabled, public: next.public, preview_emails: next.preview_emails, min_gifts: next.min_gifts, min_businesses: next.min_businesses }, updated_by: admin?.email ?? null }, { onConflict: 'key' });
  if (error) throw error;
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.KIDS_SETTINGS, entityId: SETTINGS_AUDIT_ENTITY_ID, action: PLATFORM_AUDIT_ACTION.KIDS_SETTINGS_CHANGED,
    actorId: admin?.sub, metadata: { before: normaliseKidsSettings(before), after: next },
  });
  return { data: await getKidsSettings() };
}

// ── regions ──────────────────────────────────────────────────────────────────

async function loadReviewRows({ approvedOnly = false } = {}) {
  // Keyset paging on gift_id (the table's key; lib/supabasePaging.js pages on `id`).
  const rows = [];
  let last = null;
  for (;;) {
    let q = supabaseAdmin.from('gift_kids_reviews').select('*').order('gift_id', { ascending: true }).limit(1000);
    if (approvedOnly) q = q.eq('review_status', 'approved');
    if (last) q = q.gt('gift_id', last);
    const { data, error } = await q;
    if (error) {
      if (missingSchema(error)) return [];
      throw error;
    }
    if (!data?.length) return rows;
    rows.push(...data);
    last = data[data.length - 1].gift_id;
  }
}

/** Published, unexpired Gifts of an active location of an active partner, with their region (area) id. */
async function loadSellableGifts(giftIds) {
  if (!giftIds.length) return [];
  const rows = [];
  for (let i = 0; i < giftIds.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('gifts')
      .select('id, status, end_date, location:locations(id, active, city:cities(area_id), partner:partners(active))')
      .in('id', giftIds.slice(i, i + 200));
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  const nowIso = new Date().toISOString();
  return rows
    .filter((g) => g.status === 'published' && (!g.end_date || g.end_date >= nowIso) && g.location?.active !== false && g.location?.partner?.active !== false)
    .map((g) => ({ id: g.id, location_id: g.location?.id ?? null, area_id: g.location?.city?.area_id ?? null }));
}

/** Pure: is a region live for Kids? */
export function regionIsLive({ settings, area, approvedGifts, businesses }) {
  if (!settings.enabled || !area || area.is_active === false) return false;
  const mode = KIDS_REGION_MODES.includes(area.kids_mode) ? area.kids_mode : 'auto';
  if (mode === 'off') return false;
  if (mode === 'on') return true;
  return approvedGifts >= settings.min_gifts && businesses >= settings.min_businesses;
}

async function loadAreas() {
  const { data, error } = await supabaseAdmin.from('areas').select('id, name, name_nl, name_en, slug, is_active, kids_mode').order('name');
  if (error) {
    if (missingSchema(error)) return null;
    throw error;
  }
  return data ?? [];
}

/**
 * Every region with its Kids counts and state. Counts use approved Gifts of either kind (child use or display safe) that are
 * actually sellable now; "businesses" = distinct locations.
 */
export async function getKidsRegions(settings = null) {
  const s = settings ?? (await getKidsSettings());
  const areas = await loadAreas();
  if (!areas) return { settings: s, regions: [], migration_missing: true };
  const approved = await loadReviewRows({ approvedOnly: true });
  const sellable = await loadSellableGifts(approved.map((r) => r.gift_id));
  const perArea = new Map();
  for (const g of sellable) {
    if (!g.area_id) continue;
    const e = perArea.get(g.area_id) ?? { gifts: 0, locations: new Set() };
    e.gifts += 1; if (g.location_id) e.locations.add(g.location_id);
    perArea.set(g.area_id, e);
  }
  const regions = areas.map((a) => {
    const e = perArea.get(a.id);
    const approvedGifts = e?.gifts ?? 0; const businesses = e?.locations.size ?? 0;
    return {
      id: a.id, name: a.name_nl || a.name, name_en: a.name_en || a.name, slug: a.slug, is_active: a.is_active !== false,
      kids_mode: KIDS_REGION_MODES.includes(a.kids_mode) ? a.kids_mode : 'auto',
      approved_gifts: approvedGifts, businesses,
      threshold_met: approvedGifts >= s.min_gifts && businesses >= s.min_businesses,
      live: regionIsLive({ settings: s, area: a, approvedGifts, businesses }),
    };
  });
  return { settings: s, regions };
}

export async function setRegionKidsMode(areaId, mode, admin) {
  if (!KIDS_REGION_MODES.includes(mode)) return { error: 'invalid_mode', status: 400 };
  const { data: before, error: readErr } = await supabaseAdmin.from('areas').select('id, kids_mode').eq('id', areaId).maybeSingle();
  if (readErr) throw readErr;
  if (!before) return { error: 'not_found', status: 404 };
  const { error } = await supabaseAdmin.from('areas').update({ kids_mode: mode }).eq('id', areaId);
  if (error) throw error;
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.KIDS_REGION, entityId: areaId, action: PLATFORM_AUDIT_ACTION.KIDS_REGION_MODE_CHANGED,
    actorId: admin?.sub, metadata: { before: before.kids_mode ?? 'auto', after: mode },
  });
  return { data: { id: areaId, kids_mode: mode } };
}

// ── eligibility (used by every Kids catalogue endpoint) ──────────────────────

/**
 * The Gift ids the Kids world may show right now, for one use. Empty when Kids is off globally, the region is not live, or
 * nothing is approved. `areaIds` (optional) narrows to the visitor's selected region(s); without it every live region counts.
 */
export async function getKidsEligibleGiftIds({ use = KIDS_USE.CHILD, areaIds = null } = {}) {
  const settings = await getKidsSettings();
  if (!kidsOpenFor(settings)) return new Set();
  const { regions } = await getKidsRegions(settings);
  const live = new Set(regions.filter((r) => r.live && (!areaIds?.length || areaIds.includes(r.id))).map((r) => r.id));
  if (!live.size) return new Set();
  const flag = use === KIDS_USE.DISPLAY ? 'display_safe' : 'child_use_suitable';
  const approved = (await loadReviewRows({ approvedOnly: true })).filter((r) => r[flag] === true);
  const sellable = await loadSellableGifts(approved.map((r) => r.gift_id));
  return new Set(sellable.filter((g) => live.has(g.area_id)).map((g) => g.id));
}

/** Public: may the Kids world open for this region? Used for the "for kids." entry link and the Kids Home fallback. */
export async function getKidsStatus({ areaId = null } = {}) {
  const settings = await getKidsSettings();
  if (!kidsOpenFor(settings)) return { enabled: false, region_live: false, live_area_ids: [] };
  const { regions } = await getKidsRegions(settings);
  const liveIds = regions.filter((r) => r.live).map((r) => r.id);
  // preview: true = only the Admin preview list sees this (Kids not public yet)
  return { enabled: true, preview: !settings.public, region_live: areaId ? liveIds.includes(areaId) : liveIds.length > 0, live_area_ids: liveIds };
}

// ── Admin review ─────────────────────────────────────────────────────────────

async function suggestedGiftIds() {
  const ids = new Set();
  for (const [kind, key] of SUGGEST_OPTION_KEYS) {
    const { data: opt, error } = await supabaseAdmin.from('give3_options').select('id').eq('kind', kind).eq('key', key).maybeSingle();
    if (error && !missingSchema(error)) throw error;
    if (!opt) continue;
    const { data, error: e2 } = await supabaseAdmin.from('gift_give_options').select('gift_id').eq('option_id', opt.id);
    if (e2 && !missingSchema(e2)) throw e2;
    for (const r of data ?? []) ids.add(r.gift_id);
  }
  const { data: attrs, error: e3 } = await supabaseAdmin.from('give_taxonomy_items').select('id').in('system_key', SUGGEST_ATTRIBUTE_KEYS);
  if (e3 && !missingSchema(e3)) throw e3;
  if (attrs?.length) {
    const { data, error: e4 } = await supabaseAdmin.from('gift_attributes').select('gift_id').in('attribute_id', attrs.map((a) => a.id));
    if (e4 && !missingSchema(e4)) throw e4;
    for (const r of data ?? []) ids.add(r.gift_id);
  }
  return ids;
}

async function giftSummaries(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('gifts')
      .select('id, title_nl, title_en, type, status, image_url, price_cents, value_cents, location:locations(id, name, images, city:cities(name, area_id))')
      .in('id', ids.slice(i, i + 200));
    if (error) throw error;
    out.push(...(data ?? []));
  }
  return out;
}

/**
 * Review queue. status: 'suggested' (tagged by the shared tags, no Kids review yet) | 'uncertain' | 'approved' | 'rejected'.
 * Only published Gifts are suggested; any Gift can be reviewed directly from its id.
 */
export async function listKidsReviewQueue({ status = 'suggested' } = {}) {
  const reviews = await loadReviewRows();
  const reviewed = new Map(reviews.map((r) => [r.gift_id, r]));
  let ids;
  if (status === 'suggested') {
    ids = [...(await suggestedGiftIds())].filter((id) => !reviewed.has(id));
  } else if (KIDS_REVIEW_STATUSES.includes(status)) {
    ids = reviews.filter((r) => r.review_status === status).map((r) => r.gift_id);
  } else {
    return { error: 'invalid_status', status: 400 };
  }
  const gifts = (await giftSummaries(ids)).filter((g) => status !== 'suggested' || g.status === 'published');
  const items = gifts.map((g) => ({ gift: g, review: reviewed.get(g.id) ?? null }))
    .sort((a, b) => String(a.gift.location?.name ?? '').localeCompare(String(b.gift.location?.name ?? '')) || String(a.gift.title_nl ?? '').localeCompare(String(b.gift.title_nl ?? '')));
  const counts = { suggested: 0, uncertain: 0, approved: 0, rejected: 0 };
  for (const r of reviews) counts[r.review_status] += 1;
  counts.suggested = status === 'suggested' ? items.length : [...(await suggestedGiftIds())].filter((id) => !reviewed.has(id)).length;
  return { data: { items, counts } };
}

/** Pure validation of a review form; returns { error } or { row }. */
export function validateKidsReview(input) {
  const v = input ?? {};
  if (!KIDS_REVIEW_STATUSES.includes(v.review_status)) return { error: 'invalid_status' };
  const bool = (x) => x === true;
  const age = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
  const minAge = age(v.min_age); const maxAge = age(v.max_age);
  for (const a of [minAge, maxAge]) if (a !== null && (!Number.isInteger(a) || a < 0 || a > 17)) return { error: 'invalid_age' };
  if (minAge !== null && maxAge !== null && minAge > maxAge) return { error: 'invalid_age' };
  const list = (x, allowed) => (Array.isArray(x) ? [...new Set(x)] : []).filter((s) => allowed.includes(s));
  const row = {
    review_status: v.review_status,
    display_safe: bool(v.display_safe),
    child_use_suitable: bool(v.child_use_suitable),
    min_age: minAge, max_age: maxAge,
    age_bands: list(v.age_bands, KIDS_AGE_BANDS),
    supervision: KIDS_SUPERVISION.includes(v.supervision) ? v.supervision : null,
    indoor_outdoor: list(v.indoor_outdoor, KIDS_INDOOR_OUTDOOR),
    activities: list(v.activities, KIDS_ACTIVITIES),
    group_suitable: typeof v.group_suitable === 'boolean' ? v.group_suitable : null,
    party_suitable: typeof v.party_suitable === 'boolean' ? v.party_suitable : null,
    note: v.note ? String(v.note).slice(0, 1000) : null,
  };
  if (row.review_status === 'approved' && !row.display_safe && !row.child_use_suitable) return { error: 'approval_needs_a_use' };
  if (row.review_status === 'rejected') { row.display_safe = false; row.child_use_suitable = false; }
  return { row };
}

export async function saveKidsReview(giftId, input, admin) {
  const { error: invalid, row } = validateKidsReview(input);
  if (invalid) return { error: invalid, status: 400 };
  const { data: gift, error: gErr } = await supabaseAdmin.from('gifts').select('id').eq('id', giftId).maybeSingle();
  if (gErr) throw gErr;
  if (!gift) return { error: 'not_found', status: 404 };
  const { data: before } = await supabaseAdmin.from('gift_kids_reviews').select('*').eq('gift_id', giftId).maybeSingle();
  const { data, error } = await supabaseAdmin.from('gift_kids_reviews')
    .upsert({ gift_id: giftId, ...row, reviewed_by: admin?.sub ?? null, reviewed_at: new Date().toISOString() }, { onConflict: 'gift_id' })
    .select('*').single();
  if (error) throw error;
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIFT, entityId: giftId, action: PLATFORM_AUDIT_ACTION.KIDS_REVIEW_SAVED,
    actorId: admin?.sub, reason: row.note ?? undefined, metadata: { before: before ?? null, after: row },
  });
  return { data };
}

/** The Admin-verified Kids facts a public Kids Gift page may show (age range, supervision); null when not approved. */
export async function getPublicKidsFacts(giftId) {
  const r = await getKidsReview(giftId);
  if (!r || r.review_status !== 'approved') return null;
  return { min_age: r.min_age ?? null, max_age: r.max_age ?? null, supervision: r.supervision ?? null };
}

export async function getKidsReview(giftId) {
  const { data, error } = await supabaseAdmin.from('gift_kids_reviews').select('*').eq('gift_id', giftId).maybeSingle();
  if (error && !missingSchema(error)) throw error;
  return data ?? null;
}
