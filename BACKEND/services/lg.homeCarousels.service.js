/**
 * #37 Homepage carousels (migration 238): exactly two horizontal Gift rows on Home.
 *
 *   Public:  getHomeCarousels({ lat, lng, now }) -> { seasonal, evergreen }, each null (hidden) or the row with its eligible LIVE
 *            Gifts in Admin's order. The seasonal row is the highest-priority active one running today (Amsterdam date) that has
 *            an eligible Gift: either a fixed yearly MM-DD window or, since migration 272, a Gift Calendar holiday (Easter, Mother's
 *            Day, Eid, ...) shown from lead_days before its date that year. The occasion changes on its own, every year.
 *   Admin:   list (linked counts, `is_current`) / get (Gifts with the reason one is hidden) / create / update (key + kind fixed) /
 *            set Gifts (exact order). Image upload and Gift search reuse the occasion-pages handlers (same storage, same search).
 *
 * Built on the occasion-pages helpers (migration 229): the same Discover eligibility, hidden reasons, Amsterdam date and linking.
 * Every read tolerates migration 238 not being applied yet (public: both rows null; Admin: `available: false`).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listDiscoverableGiftsByIds } from './lg.public.service.js';
import { amsterdamDate, describeLinkedGifts, fail, isMediaUrl, replaceLinkedGifts } from './lg.occasionPages.service.js';
import { computeHolidaySpan } from '../lib/holidayRules.js';
import { themeForCarousel } from '../lib/themeBanners.js';

export const CAROUSEL_FIELDS = 'id, kind, key, title_nl, title_en, subtitle_nl, subtitle_en, see_all_href, background_image_url, starts_md, ends_md, active, display_order, created_at, updated_at';
// Migration 272: a seasonal row may follow a Gift Calendar holiday instead of a fixed window.
const HOLIDAY_FIELDS = 'holiday_key, lead_days, trail_days';
const FIELDS_272 = `${CAROUSEL_FIELDS}, ${HOLIDAY_FIELDS}`;
const HOLIDAY_RULE_FIELDS = 'library_key, name_nl, name_en, rule_type, rule_month, rule_day, rule_nth, rule_weekday, rule_easter_offset, explicit_dates, duration_days, weekend_shift, active, in_catalogue, sort_order';
const DEFAULT_LEAD_DAYS = 21;
const MAX_LEAD_DAYS = 120;
const MAX_TRAIL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
export const KINDS = ['seasonal', 'evergreen'];
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const MD_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const HREF_RE = /^\/(?!\/)[^\s"'<>\\]*$/;
const HOLIDAY_KEY_RE = /^[a-z0-9_]{2,60}$/;
const MAX_PUBLIC_GIFTS = 30;
const UNAVAILABLE = 'Homepage carousels are available once database migration 238 is applied.';

const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /home_carousel/.test(error.message ?? ''));
// Migration 272 not applied yet: the holiday columns do not exist (Postgres 42703 / PostgREST PGRST204), rows then behave as before.
const missing272 = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204' || /holiday_key|lead_days|trail_days/.test(error.message ?? ''));

/** Runs a home_carousels select with the migration-272 columns, falling back to the old columns before the migration. */
async function selectCarousels(build) {
  const res = await build(FIELDS_272);
  if (!missing272(res.error)) return res;
  return build(CAROUSEL_FIELDS);
}

/** The Gift Calendar holidays by library_key (all of them, so a row keeps working if a holiday is hidden from the calendar). */
async function loadHolidays() {
  const { data, error } = await supabaseAdmin.from('gift_calendar_holidays').select(HOLIDAY_RULE_FIELDS).not('library_key', 'is', null);
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703') return new Map();
    throw error;
  }
  return new Map((data ?? []).map((h) => [h.library_key, h]));
}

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

const utcDay = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const isoDay = (date) => date.toISOString().slice(0, 10);

/**
 * The window of a holiday row that contains `now` (Amsterdam date), or null: from `lead_days` before the holiday's first day in a year
 * until `trail_days` after its last day. Last, this and next year's occurrences are tried, so a window may cross New Year.
 */
export function holidayWindowAt(row, holiday, now = new Date()) {
  if (!holiday) return null;
  const { y, m, d } = amsterdamDate(now);
  const today = utcDay(y, m, d).getTime();
  const lead = Number.isInteger(row.lead_days) ? row.lead_days : DEFAULT_LEAD_DAYS;
  const trail = Number.isInteger(row.trail_days) ? row.trail_days : 0;
  for (const year of [y - 1, y, y + 1]) {
    const span = computeHolidaySpan(holiday, year);
    if (!span) continue;
    const start = span.start.getTime() - lead * DAY_MS;
    const end = span.end.getTime() + trail * DAY_MS;
    if (today >= start && today <= end) return { start: isoDay(new Date(start)), end: isoDay(new Date(end)), holiday_date: isoDay(span.start) };
  }
  return null;
}

/** The next window of a holiday row that ends today or later (for Admin: "shown from ... to ..."), or null when no date is known. */
export function nextHolidayWindow(row, holiday, now = new Date()) {
  if (!holiday) return null;
  const { y, m, d } = amsterdamDate(now);
  const today = utcDay(y, m, d).getTime();
  const lead = Number.isInteger(row.lead_days) ? row.lead_days : DEFAULT_LEAD_DAYS;
  const trail = Number.isInteger(row.trail_days) ? row.trail_days : 0;
  for (const year of [y - 1, y, y + 1, y + 2]) {
    const span = computeHolidaySpan(holiday, year);
    if (!span) continue;
    const end = span.end.getTime() + trail * DAY_MS;
    if (end >= today) return { start: isoDay(new Date(span.start.getTime() - lead * DAY_MS)), end: isoDay(new Date(end)), holiday_date: isoDay(span.start) };
  }
  return null;
}

/** Is a seasonal row running today? Fixed rows use their MM-DD window, holiday rows the holiday's date in that year. */
export function isSeasonRunning(row, holidays = new Map(), now = new Date()) {
  if (row?.kind !== 'seasonal' || row.active !== true) return false;
  if (row.holiday_key) return !!holidayWindowAt(row, holidays.get(row.holiday_key), now);
  return inSeasonWindow(row.starts_md, row.ends_md, now);
}

/** Every seasonal row running today, in priority order (lowest display_order first, then oldest). */
export function runningSeasons(rows, holidays = new Map(), now = new Date()) {
  return (rows ?? [])
    .filter((r) => isSeasonRunning(r, holidays, now))
    .sort((a, b) => (a.display_order - b.display_order) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
}

/** The highest-priority seasonal row running today; null = none. (Home additionally skips a row without eligible Gifts.) */
export function activeSeason(rows, now = new Date(), holidays = new Map()) {
  return runningSeasons(rows, holidays, now)[0] ?? null;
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
  // When a seasonal row runs: a Gift Calendar holiday (holiday_key + lead / trail days) OR a fixed yearly window (starts_md / ends_md).
  if (kind === 'evergreen') {
    for (const f of ['starts_md', 'ends_md', 'holiday_key']) if (body?.[f]) errors[f] = 'not_for_evergreen';
    if (!existing) { out.starts_md = null; out.ends_md = null; }
  } else if (kind === 'seasonal') {
    const touchesSchedule = !existing || ['holiday_key', 'starts_md', 'ends_md'].some((f) => body?.[f] !== undefined);
    if (touchesSchedule) {
      const holidayKey = body?.holiday_key !== undefined ? clean(body.holiday_key, 60) || null : existing?.holiday_key ?? null;
      if (holidayKey) {
        if (!HOLIDAY_KEY_RE.test(holidayKey)) errors.holiday_key = 'invalid_holiday';
        else { out.holiday_key = holidayKey; out.starts_md = null; out.ends_md = null; }
      } else {
        out.holiday_key = null;
        for (const f of ['starts_md', 'ends_md']) {
          const v = clean(body?.[f] !== undefined ? body[f] : existing?.[f], 5);
          if (!v) errors[f] = 'required';
          else if (!isValidMonthDay(v)) errors[f] = 'invalid_date';
          else out[f] = v;
        }
      }
    }
    for (const [f, max] of [['lead_days', MAX_LEAD_DAYS], ['trail_days', MAX_TRAIL_DAYS]]) {
      if (body?.[f] === undefined || body[f] === null || body[f] === '') continue;
      const n = Number(body[f]);
      if (!Number.isInteger(n) || n < 0 || n > max) errors[f] = 'invalid_days';
      else out[f] = n;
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
  // Theme Calendar V3: the banner theme of this row (null = none); the app shows its images while the V3 preview is switched on.
  theme_key: themeForCarousel(c),
  gifts,
});

// ─── Public ─────────────────────────────────────────────────────────────────

const NONE = Object.freeze({ seasonal: null, evergreen: null });

/**
 * Both rows for Home. A row without an eligible LIVE Gift is null (hidden). Never throws for a missing table.
 * `kidsGiftIds` (a Set, LocalGifts for Kids) keeps only those linked Gifts; a row left without one is hidden the same way.
 */
export async function getHomeCarousels({ lat, lng, now = new Date(), kidsGiftIds = null } = {}) {
  const { data: rows, error } = await selectCarousels((f) => supabaseAdmin.from('home_carousels').select(f).eq('active', true).order('display_order'));
  if (missing(error)) return { ...NONE };
  if (error) throw error;
  const holidays = (rows ?? []).some((r) => r.holiday_key) ? await loadHolidays() : new Map();
  // Every seasonal row running today, in priority order: the first one with an eligible Gift is shown, so a scheduled moment
  // nobody has linked Gifts to yet gives way to the next one instead of hiding the row.
  const seasons = runningSeasons(rows, holidays, now);
  const evergreen = (rows ?? []).filter((r) => r.kind === 'evergreen').sort((a, b) => a.display_order - b.display_order)[0] ?? null;
  const picked = [...seasons, evergreen].filter(Boolean);
  if (!picked.length) return { ...NONE };

  const { data: links, error: lErr } = await supabaseAdmin.from('home_carousel_gifts').select('carousel_id, gift_id, sort_order').in('carousel_id', picked.map((c) => c.id)).order('sort_order');
  if (missing(lErr)) return { ...NONE };
  if (lErr) throw lErr;
  const ordered = [...(links ?? [])].filter((l) => !kidsGiftIds || kidsGiftIds.has(l.gift_id)).sort((a, b) => a.sort_order - b.sort_order);
  if (kidsGiftIds && !ordered.length) return { ...NONE };
  const eligible = await listDiscoverableGiftsByIds([...new Set(ordered.map((l) => l.gift_id))], { lat, lng });
  const byId = new Map(eligible.map((g) => [g.id, g]));

  const build = (c) => {
    if (!c) return null;
    const gifts = ordered.filter((l) => l.carousel_id === c.id && byId.has(l.gift_id)).slice(0, MAX_PUBLIC_GIFTS).map((l) => byId.get(l.gift_id));
    return gifts.length ? publicCarousel(c, gifts) : null;
  };
  const seasonal = seasons.map(build).find(Boolean) ?? null;
  return { seasonal, evergreen: build(evergreen) };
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

/** Admin: how a seasonal row's schedule reads today (current or next window, with the holiday's own date for a holiday row). */
function scheduleInfo(row, holidays, now) {
  if (row.kind !== 'seasonal') return null;
  if (!row.holiday_key) return { type: 'fixed', starts_md: row.starts_md, ends_md: row.ends_md };
  const holiday = holidays.get(row.holiday_key);
  return {
    type: 'holiday',
    holiday_key: row.holiday_key,
    holiday_name: holiday ? { nl: holiday.name_nl, en: holiday.name_en } : null,
    holiday_missing: !holiday,
    lead_days: row.lead_days ?? DEFAULT_LEAD_DAYS,
    trail_days: row.trail_days ?? 0,
    window: nextHolidayWindow(row, holiday, now), // null = no known date (e.g. a lunar holiday whose next years are not entered yet)
  };
}

/** Admin picker: the Gift Calendar holidays a seasonal row can follow (calendar order), with their next date. */
function holidayOptions(holidays, now) {
  return [...holidays.values()]
    .filter((h) => h.active !== false && h.in_catalogue !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((h) => ({ key: h.library_key, name: { nl: h.name_nl, en: h.name_en }, next_date: nextHolidayWindow({ lead_days: 0, trail_days: 0 }, h, now)?.holiday_date ?? null }));
}

export async function adminListHomeCarousels(now = new Date()) {
  const { data, error } = await selectCarousels((f) => supabaseAdmin.from('home_carousels').select(f).order('kind').order('display_order'));
  if (missing(error)) return { available: false, carousels: [] };
  if (error) throw error;
  const rows = [...(data ?? [])].sort((a, b) => (a.kind === b.kind ? a.display_order - b.display_order : a.kind === 'seasonal' ? -1 : 1));
  const counts = await linkCounts(rows.map((r) => r.id));
  const holidays = await loadHolidays();
  const holidaysSupported = rows.length === 0 || Object.prototype.hasOwnProperty.call(rows[0], 'holiday_key');
  const running = runningSeasons(rows, holidays, now);
  // The row Home shows now: the first running one with linked Gifts (Home also checks each Gift is still LIVE and eligible).
  const shown = running.find((r) => (counts.get(r.id) ?? 0) > 0) ?? null;
  return {
    available: true,
    holidays_supported: holidaysSupported,
    holiday_options: holidaysSupported ? holidayOptions(holidays, now) : [],
    carousels: rows.map((r) => ({
      ...r,
      linked_gift_count: counts.get(r.id) ?? 0,
      is_running: r.kind === 'seasonal' ? running.some((x) => x.id === r.id) : r.active === true,
      is_current: r.kind === 'seasonal' ? r.id === shown?.id : r.active === true,
      schedule: scheduleInfo(r, holidays, now),
    })),
  };
}

async function getRow(id) {
  const { data, error } = await selectCarousels((f) => supabaseAdmin.from('home_carousels').select(f).eq('id', id).maybeSingle());
  if (missing(error)) throw fail(503, 'home_carousels_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

export async function adminGetHomeCarousel(id, now = new Date()) {
  const row = await getRow(id);
  if (!row) return null;
  const gifts = await describeLinkedGifts('home_carousel_gifts', 'carousel_id', id);
  const holidays = row.holiday_key ? await loadHolidays() : new Map();
  const isCurrent = row.kind === 'seasonal' ? isSeasonRunning(row, holidays, now) : row.active === true;
  return { ...row, is_current: isCurrent, schedule: scheduleInfo(row, holidays, now), gifts };
}

/** A holiday row needs migration 272 and a holiday that exists in the Gift Calendar library. */
async function assertHolidayUsable(value) {
  const wantsHolidayColumns = value.holiday_key != null || value.lead_days !== undefined || value.trail_days !== undefined;
  if (!wantsHolidayColumns) return;
  const probe = await supabaseAdmin.from('home_carousels').select('holiday_key').limit(1);
  if (missing272(probe.error)) throw fail(503, 'holidays_unavailable', 'Holiday-based carousels are available once database migration 272 is applied.', { holiday_key: 'migration_272' });
  if (value.holiday_key != null && !(await loadHolidays()).has(value.holiday_key)) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', { holiday_key: 'unknown_holiday' });
}

/** Before migration 272 the holiday columns do not exist: never send their (empty) values in a fixed-window write. */
function stripHolidayNulls(value) {
  if (value.holiday_key === null && value.lead_days === undefined && value.trail_days === undefined) {
    const { holiday_key: _ignored, ...rest } = value;
    return rest;
  }
  return value;
}

export async function adminCreateHomeCarousel(body) {
  const { value: validated, errors } = validateHomeCarousel(body);
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  await assertHolidayUsable(validated);
  const value = stripHolidayNulls(validated);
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
  if (missing272(error)) throw fail(503, 'holidays_unavailable', 'Holiday-based carousels are available once database migration 272 is applied.');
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
  const { value: validated, errors } = validateHomeCarousel(body, { existing });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (validated.holiday_key != null && validated.holiday_key !== existing.holiday_key) await assertHolidayUsable(validated);
  else if (validated.lead_days !== undefined || validated.trail_days !== undefined) await assertHolidayUsable(validated);
  const value = Object.prototype.hasOwnProperty.call(existing, 'holiday_key') ? validated : stripHolidayNulls(validated);
  if (!Object.keys(value).length) return existing;
  const { data, error } = await selectCarousels((f) => supabaseAdmin.from('home_carousels').update(value).eq('id', id).select(f).single());
  if (missing272(error)) throw fail(503, 'holidays_unavailable', 'Holiday-based carousels are available once database migration 272 is applied.');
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
