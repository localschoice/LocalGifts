/**
 * #37 Homepage carousels (migration 238): exactly two horizontal Gift rows on Home.
 *
 *   Public:  getHomeCarousels({ lat, lng, now }) -> { seasonal, evergreen }, each null (hidden) or the row with its eligible LIVE
 *            Gifts in Admin's order. The seasonal row is the active one whose yearly MM-DD window holds today's Amsterdam date, so
 *            the occasion changes on its own.
 *   Admin:   list (linked counts, `is_current`) / get (Gifts with the reason one is hidden) / create / update (key + kind fixed) /
 *            set Gifts (exact order). Image upload and Gift search reuse the occasion-pages handlers (same storage, same search).
 *
 * Built on the occasion-pages helpers (migration 229): the same Discover eligibility, hidden reasons, Amsterdam date and linking.
 * Every read tolerates migration 238 not being applied yet (public: both rows null; Admin: `available: false`).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listDiscoverableGiftsByIds } from './lg.public.service.js';
import { amsterdamDate, describeLinkedGifts, fail, isMediaUrl, replaceLinkedGifts } from './lg.occasionPages.service.js';

export const CAROUSEL_FIELDS = 'id, kind, key, title_nl, title_en, subtitle_nl, subtitle_en, see_all_href, background_image_url, starts_md, ends_md, active, display_order, created_at, updated_at';
export const KINDS = ['seasonal', 'evergreen'];
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const MD_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const HREF_RE = /^\/(?!\/)[^\s"'<>\\]*$/;
const MAX_PUBLIC_GIFTS = 30;
const UNAVAILABLE = 'Homepage carousels are available once database migration 238 is applied.';

const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /home_carousel/.test(error.message ?? ''));

// ─── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** 'MM-DD' that exists in some year (29 Feb allowed). */
export function isValidMonthDay(md) {
  const m = MD_RE.exec(md ?? '');
  if (!m) return false;
  return Number(m[2]) <= new Date(Date.UTC(2024, Number(m[1]), 0)).getUTCDate(); // 2024 = leap year
}

const mdNumber = (md) => Number(md.slice(0, 2)) * 100 + Number(md.slice(3, 5));

/** Is the Amsterdam date of `now` inside the inclusive yearly window start..end? A window may wrap over New Year (12-15..01-06). */
export function inSeasonWindow(startsMd, endsMd, now = new Date()) {
  if (!isValidMonthDay(startsMd) || !isValidMonthDay(endsMd)) return false;
  const { m, d } = amsterdamDate(now);
  const today = m * 100 + d;
  const s = mdNumber(startsMd); const e = mdNumber(endsMd);
  return s <= e ? today >= s && today <= e : today >= s || today <= e;
}

/** The active seasonal row whose window contains today (Amsterdam); with overlaps the lowest display_order wins. null = none. */
export function activeSeason(rows, now = new Date()) {
  return (rows ?? [])
    .filter((r) => r.kind === 'seasonal' && r.active === true && inSeasonWindow(r.starts_md, r.ends_md, now))
    .sort((a, b) => (a.display_order - b.display_order) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))[0] ?? null;
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? null : undefined);

/** Validates an Admin create / update body. Returns { value } or { errors: { field: code } }. `existing` = update. */
export function validateHomeCarousel(body, { existing = null } = {}) {
  const errors = {};
  const out = {};
  let kind;
  if (!existing) {
    kind = String(body?.kind ?? '');
    if (!KINDS.includes(kind)) errors.kind = 'invalid_kind';
    out.kind = kind;
    const key = String(body?.key ?? '').trim().toLowerCase();
    if (!KEY_RE.test(key)) errors.key = 'invalid_key';
    out.key = key;
  } else {
    kind = existing.kind;
    if (body?.kind !== undefined && body.kind !== existing.kind) errors.kind = 'kind_immutable';
    if (body?.key !== undefined && body.key !== existing.key) errors.key = 'key_immutable';
  }
  for (const f of ['title_nl', 'title_en']) {
    if (!existing || body?.[f] !== undefined) {
      const v = clean(body?.[f], 80);
      if (!v) errors[f] = 'required';
      else out[f] = v;
    }
  }
  for (const f of ['subtitle_nl', 'subtitle_en']) if (body?.[f] !== undefined) out[f] = clean(body[f], 160) || null;
  if (!existing || body?.see_all_href !== undefined) {
    const h = clean(body?.see_all_href, 200) || (existing ? '' : '/discover');
    if (!HREF_RE.test(h)) errors.see_all_href = 'invalid_href';
    else out.see_all_href = h;
  }
  if (body?.background_image_url !== undefined) {
    const b = body.background_image_url || null;
    if (b && !isMediaUrl(b)) errors.background_image_url = 'invalid_media';
    else out.background_image_url = b;
  }
  for (const f of ['starts_md', 'ends_md']) {
    if (kind === 'evergreen') {
      if (body?.[f]) errors[f] = 'not_for_evergreen';
      else if (!existing) out[f] = null;
    } else if (kind === 'seasonal' && (!existing || body?.[f] !== undefined)) {
      const v = clean(body?.[f], 5);
      if (!v) errors[f] = 'required';
      else if (!isValidMonthDay(v)) errors[f] = 'invalid_date';
      else out[f] = v;
    }
  }
  if (body?.active !== undefined) out.active = body.active === true;
  if (body?.display_order !== undefined) {
    const n = Number(body.display_order);
    if (!Number.isInteger(n) || n < 0 || n > 100000) errors.display_order = 'invalid_order';
    else out.display_order = n;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

const publicCarousel = (c, gifts) => ({
  key: c.key,
  kind: c.kind,
  title: { nl: c.title_nl, en: c.title_en },
  subtitle: { nl: c.subtitle_nl ?? null, en: c.subtitle_en ?? null },
  see_all_href: c.see_all_href || '/discover',
  background_image_url: c.background_image_url ?? null,
  gifts,
});

// ─── Public ─────────────────────────────────────────────────────────────────

const NONE = Object.freeze({ seasonal: null, evergreen: null });

/** Both rows for Home. A row without an eligible LIVE Gift is null (hidden). Never throws for a missing table. */
export async function getHomeCarousels({ lat, lng, now = new Date() } = {}) {
  const { data: rows, error } = await supabaseAdmin.from('home_carousels').select(CAROUSEL_FIELDS).eq('active', true).order('display_order');
  if (missing(error)) return { ...NONE };
  if (error) throw error;
  const seasonal = activeSeason(rows, now);
  const evergreen = (rows ?? []).filter((r) => r.kind === 'evergreen').sort((a, b) => a.display_order - b.display_order)[0] ?? null;
  const picked = [seasonal, evergreen].filter(Boolean);
  if (!picked.length) return { ...NONE };

  const { data: links, error: lErr } = await supabaseAdmin.from('home_carousel_gifts').select('carousel_id, gift_id, sort_order').in('carousel_id', picked.map((c) => c.id)).order('sort_order');
  if (missing(lErr)) return { ...NONE };
  if (lErr) throw lErr;
  const ordered = [...(links ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const eligible = await listDiscoverableGiftsByIds([...new Set(ordered.map((l) => l.gift_id))], { lat, lng });
  const byId = new Map(eligible.map((g) => [g.id, g]));

  const build = (c) => {
    if (!c) return null;
    const gifts = ordered.filter((l) => l.carousel_id === c.id && byId.has(l.gift_id)).slice(0, MAX_PUBLIC_GIFTS).map((l) => byId.get(l.gift_id));
    return gifts.length ? publicCarousel(c, gifts) : null;
  };
  return { seasonal: build(seasonal), evergreen: build(evergreen) };
}

// ─── Admin ──────────────────────────────────────────────────────────────────

async function linkCounts(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from('home_carousel_gifts').select('carousel_id').in('carousel_id', ids);
  if (error) throw error;
  const m = new Map();
  for (const r of data ?? []) m.set(r.carousel_id, (m.get(r.carousel_id) ?? 0) + 1);
  return m;
}

export async function adminListHomeCarousels(now = new Date()) {
  const { data, error } = await supabaseAdmin.from('home_carousels').select(CAROUSEL_FIELDS).order('kind').order('display_order');
  if (missing(error)) return { available: false, carousels: [] };
  if (error) throw error;
  const rows = [...(data ?? [])].sort((a, b) => (a.kind === b.kind ? a.display_order - b.display_order : a.kind === 'seasonal' ? -1 : 1));
  const counts = await linkCounts(rows.map((r) => r.id));
  const season = activeSeason(rows, now);
  return {
    available: true,
    carousels: rows.map((r) => ({
      ...r,
      linked_gift_count: counts.get(r.id) ?? 0,
      is_current: r.kind === 'seasonal' ? r.id === season?.id : r.active === true,
    })),
  };
}

async function getRow(id) {
  const { data, error } = await supabaseAdmin.from('home_carousels').select(CAROUSEL_FIELDS).eq('id', id).maybeSingle();
  if (missing(error)) throw fail(503, 'home_carousels_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

export async function adminGetHomeCarousel(id, now = new Date()) {
  const row = await getRow(id);
  if (!row) return null;
  const gifts = await describeLinkedGifts('home_carousel_gifts', 'carousel_id', id);
  const isCurrent = row.kind === 'seasonal' ? row.active === true && inSeasonWindow(row.starts_md, row.ends_md, now) : row.active === true;
  return { ...row, is_current: isCurrent, gifts };
}

export async function adminCreateHomeCarousel(body) {
  const { value, errors } = validateHomeCarousel(body);
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (value.kind === 'evergreen') {
    const { data: ever, error: eErr } = await supabaseAdmin.from('home_carousels').select('id').eq('kind', 'evergreen').limit(1);
    if (missing(eErr)) throw fail(503, 'home_carousels_unavailable', UNAVAILABLE);
    if (eErr) throw eErr;
    if ((ever ?? []).length) throw fail(409, 'evergreen_exists', 'There is already an evergreen carousel; edit that one.', { kind: 'evergreen_exists' });
  }
  if (value.display_order === undefined) {
    const { data: last } = await supabaseAdmin.from('home_carousels').select('display_order').order('display_order', { ascending: false }).limit(1).maybeSingle();
    value.display_order = (last?.display_order ?? 0) + 10;
  }
  const { data, error } = await supabaseAdmin.from('home_carousels').insert(value).select(CAROUSEL_FIELDS).single();
  if (error?.code === '23505') {
    if (/one_evergreen/.test(error.message ?? '')) throw fail(409, 'evergreen_exists', 'There is already an evergreen carousel; edit that one.', { kind: 'evergreen_exists' });
    throw fail(409, 'duplicate_key', 'This key is already used.', { key: 'duplicate_key' });
  }
  if (missing(error)) throw fail(503, 'home_carousels_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

export async function adminUpdateHomeCarousel(id, body) {
  const existing = await getRow(id);
  if (!existing) throw fail(404, 'not_found');
  const { value, errors } = validateHomeCarousel(body, { existing });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (!Object.keys(value).length) return existing;
  const { data, error } = await supabaseAdmin.from('home_carousels').update(value).eq('id', id).select(CAROUSEL_FIELDS).single();
  if (error) throw error;
  return data;
}

/** Replaces the carousel's Gifts with `giftIds` in that exact order (link, unlink and reorder in one server-confirmed call). */
export async function adminSetHomeCarouselGifts(id, giftIds) {
  const row = await getRow(id);
  if (!row) throw fail(404, 'not_found');
  await replaceLinkedGifts('home_carousel_gifts', 'carousel_id', id, giftIds);
  return adminGetHomeCarousel(id);
}
