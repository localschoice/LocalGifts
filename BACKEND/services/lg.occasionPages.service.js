/**
 * Give Home V15 occasion pages (migration 229): Kerst | Verjaardag | Bedankje at launch, more through Admin.
 *
 *   Public:  listActiveOccasionPages()  -> hero tiles + "Alle momenten" (Admin order, with the Christmas countdown)
 *            getOccasionPage(key)       -> one page with its Admin-linked Gifts that pass the existing Discover eligibility
 *   Admin:   list / create / update (key immutable) / link / unlink / reorder Gifts, with the reason a linked Gift is hidden.
 *
 * Never touches Give matching or Discover ranking: the page shows only its own linked Gifts in Admin's manual order.
 * Every read tolerates migration 229 not being applied yet (public: no occasions; Admin: `available: false`).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listDiscoverableGiftsByIds } from './lg.public.service.js';
import { consumerAvailability } from '../lib/availability.js';

export const PAGE_FIELDS = 'id, key, title_nl, title_en, tile_label_nl, tile_label_en, banner_title_nl, banner_title_en, banner_text_nl, banner_text_en, countdown_rule, tile_image_url, banner_image_url, active, display_order, created_at, updated_at';
const TZ = 'Europe/Amsterdam';
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const RULE_RE = /^annual:(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /give_occasion_page/.test(error.message ?? ''));
export const fail = (status, code, message, fields) => Object.assign(new Error(message ?? code), { status, code, fields });

// ─── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** The calendar date in Amsterdam as { y, m, d }. */
export function amsterdamDate(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/**
 * Days until the next occurrence of an 'annual:MM-DD' rule, in Amsterdam. 0 on the day itself, never negative; the day after, it
 * counts toward next year. null for no / invalid rule.
 */
export function countdownDays(rule, now = new Date()) {
  const m = RULE_RE.exec(rule ?? '');
  if (!m) return null;
  const month = Number(m[1]); const day = Number(m[2]);
  const today = amsterdamDate(now);
  const todayUtc = Date.UTC(today.y, today.m - 1, today.d);
  // A day the month does not have in that year (29 Feb) falls on the month's last day, never in the next month.
  const on = (y) => Date.UTC(y, month - 1, Math.min(day, new Date(Date.UTC(y, month, 0)).getUTCDate()));
  let target = on(today.y);
  if (target < todayUtc) target = on(today.y + 1);
  return Math.round((target - todayUtc) / 86400000);
}

export const isMediaUrl = (v) => typeof v === 'string' && (/^\/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp)$/i.test(v) || /^https:\/\/[^\s"'<>]+$/i.test(v));
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? null : undefined);

/**
 * Validates an Admin create / update body. Returns { value } or { errors: { field: code } }. `existing` = update (key not allowed).
 */
export function validateOccasionPage(body, { existing = null } = {}) {
  const errors = {};
  const out = {};
  if (!existing) {
    const key = String(body?.key ?? '').trim().toLowerCase();
    if (!KEY_RE.test(key)) errors.key = 'invalid_key';
    out.key = key;
  } else if (body?.key !== undefined && body.key !== existing.key) {
    errors.key = 'key_immutable';
  }
  const required = ['title_nl', 'title_en', 'tile_label_nl', 'tile_label_en'];
  for (const f of required) {
    if (!existing || body?.[f] !== undefined) {
      const v = clean(body?.[f], 80);
      if (!v) errors[f] = 'required';
      else out[f] = v;
    }
  }
  for (const f of ['banner_title_nl', 'banner_title_en']) if (body?.[f] !== undefined) out[f] = clean(body[f], 80) || null;
  for (const f of ['banner_text_nl', 'banner_text_en']) if (body?.[f] !== undefined) out[f] = clean(body[f], 200) || null;
  if (body?.countdown_rule !== undefined) {
    const r = clean(body.countdown_rule, 20) || null;
    if (r && !RULE_RE.test(r)) errors.countdown_rule = 'invalid_rule';
    else out.countdown_rule = r;
  }
  if (!existing || body?.tile_image_url !== undefined) {
    if (!isMediaUrl(body?.tile_image_url)) errors.tile_image_url = body?.tile_image_url ? 'invalid_media' : 'required';
    else out.tile_image_url = body.tile_image_url;
  }
  if (body?.banner_image_url !== undefined) {
    const b = body.banner_image_url || null;
    if (b && !isMediaUrl(b)) errors.banner_image_url = 'invalid_media';
    else out.banner_image_url = b;
  }
  if (body?.active !== undefined) out.active = body.active === true;
  if (body?.display_order !== undefined) {
    const n = Number(body.display_order);
    if (!Number.isInteger(n) || n < 0 || n > 100000) errors.display_order = 'invalid_order';
    else out.display_order = n;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

/** Why a linked Gift is not shown publicly (Admin). null = shown. */
export function hiddenReason(gift, eligibleIds) {
  if (!gift) return 'deleted';
  if (eligibleIds.has(gift.id)) return null;
  if (gift.status !== 'published') return gift.status === 'draft' ? 'draft' : gift.status === 'paused' ? 'paused' : 'not_published';
  if (gift.end_date && new Date(gift.end_date) < new Date()) return 'ended';
  if (gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit) return 'sold_out';
  if (gift.location?.active !== true) return 'business_inactive';
  const state = consumerAvailability({ gift, location: gift.location }).state;
  if (state !== 'live') return state === 'no_amounts' ? 'no_amounts' : 'not_live';
  return 'not_classified';
}

const publicPage = (p, now) => ({
  key: p.key,
  title: { nl: p.title_nl, en: p.title_en },
  tile_label: { nl: p.tile_label_nl, en: p.tile_label_en },
  banner_title: { nl: p.banner_title_nl ?? p.tile_label_nl, en: p.banner_title_en ?? p.tile_label_en },
  banner_text: { nl: p.banner_text_nl ?? null, en: p.banner_text_en ?? null },
  tile_image_url: p.tile_image_url,
  banner_image_url: p.banner_image_url ?? null,
  countdown_days: countdownDays(p.countdown_rule, now),
});

// ─── Public ─────────────────────────────────────────────────────────────────

/**
 * `kidsGiftIds` (a Set, LocalGifts for Kids): only pages with at least one linked Gift that is both in the Set and passes the
 * Discover eligibility; the regular world lists every active page as before.
 */
export async function listActiveOccasionPages(now = new Date(), { kidsGiftIds = null } = {}) {
  const { data, error } = await supabaseAdmin.from('give_occasion_pages').select(PAGE_FIELDS).eq('active', true).order('display_order').order('created_at');
  if (missing(error)) return [];
  if (error) throw error;
  let pages = data ?? [];
  if (kidsGiftIds) {
    if (!pages.length || !kidsGiftIds.size) return [];
    const { data: links, error: lErr } = await supabaseAdmin.from('give_occasion_page_gifts').select('occasion_page_id, gift_id').in('occasion_page_id', pages.map((p) => p.id));
    if (lErr) throw lErr;
    const kidsLinks = (links ?? []).filter((l) => kidsGiftIds.has(l.gift_id));
    const shown = new Set((await listDiscoverableGiftsByIds([...new Set(kidsLinks.map((l) => l.gift_id))])).map((g) => g.id));
    const withGift = new Set(kidsLinks.filter((l) => shown.has(l.gift_id)).map((l) => l.occasion_page_id));
    pages = pages.filter((p) => withGift.has(p.id));
  }
  return pages.map((p) => publicPage(p, now));
}

/**
 * @returns {Promise<null | { occasion, gifts }>} null = unknown or inactive key (the page shows its unavailable state).
 * `kidsGiftIds` (a Set, LocalGifts for Kids) keeps only those linked Gifts (the page itself still opens, possibly empty).
 */
export async function getOccasionPage(key, { lat, lng, now = new Date(), kidsGiftIds = null } = {}) {
  if (!KEY_RE.test(String(key ?? ''))) return null;
  const { data: page, error } = await supabaseAdmin.from('give_occasion_pages').select(PAGE_FIELDS).eq('key', key).eq('active', true).maybeSingle();
  if (missing(error)) return null;
  if (error) throw error;
  if (!page) return null;
  const { data: links, error: lErr } = await supabaseAdmin.from('give_occasion_page_gifts').select('gift_id, sort_order').eq('occasion_page_id', page.id).order('sort_order');
  if (lErr) throw lErr;
  const order = new Map((links ?? []).filter((l) => !kidsGiftIds || kidsGiftIds.has(l.gift_id)).map((l, i) => [l.gift_id, i]));
  const gifts = await listDiscoverableGiftsByIds([...order.keys()], { lat, lng });
  gifts.sort((a, b) => order.get(a.id) - order.get(b.id));
  return { occasion: publicPage(page, now), gifts: gifts.map((g, i) => ({ ...g, occasion_order: i })) };
}

// ─── Admin ──────────────────────────────────────────────────────────────────

async function linkCounts(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from('give_occasion_page_gifts').select('occasion_page_id').in('occasion_page_id', ids);
  if (error) throw error;
  const m = new Map();
  for (const r of data ?? []) m.set(r.occasion_page_id, (m.get(r.occasion_page_id) ?? 0) + 1);
  return m;
}

export async function adminListOccasionPages(now = new Date()) {
  const { data, error } = await supabaseAdmin.from('give_occasion_pages').select(PAGE_FIELDS).order('display_order').order('created_at');
  if (missing(error)) return { available: false, occasions: [] };
  if (error) throw error;
  const counts = await linkCounts((data ?? []).map((p) => p.id));
  return {
    available: true,
    occasions: (data ?? []).map((p) => ({ ...p, linked_gift_count: counts.get(p.id) ?? 0, countdown_days: countdownDays(p.countdown_rule, now) })),
  };
}

async function getPageRow(id) {
  const { data, error } = await supabaseAdmin.from('give_occasion_pages').select(PAGE_FIELDS).eq('id', id).maybeSingle();
  if (missing(error)) throw fail(503, 'occasion_pages_unavailable', 'Occasion pages are available once database migration 229 is applied.');
  if (error) throw error;
  return data;
}

// Shared with the homepage carousels (lg.homeCarousels.service.js, migration 238): one linked-Gift list per owner row, in Admin order.
const LINKED_GIFT_EMBED = 'gift_id, sort_order, gift:gifts(id, type, title_nl, title_en, status, price_cents, image_url, end_date, quantity_limit, quantity_sold, availability_state, is_flexible_value, enabled_value_cents, location:locations(id, name, active, availability_state, partner:partners(onboarding_status, active)))';

/** The Admin view of an owner's linked Gifts (`table`.`ownerCol` = ownerId), in sort order, each with the reason it is hidden publicly. */
export async function describeLinkedGifts(table, ownerCol, ownerId) {
  const { data, error } = await supabaseAdmin.from(table).select(LINKED_GIFT_EMBED).eq(ownerCol, ownerId).order('sort_order');
  if (error) throw error;
  const links = [...(data ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const eligible = new Set((await listDiscoverableGiftsByIds(links.map((l) => l.gift_id))).map((g) => g.id));
  return links.map((l) => ({
    gift_id: l.gift_id,
    sort_order: l.sort_order,
    title_nl: l.gift?.title_nl ?? null,
    title_en: l.gift?.title_en ?? null,
    type: l.gift?.type ?? null,
    price_cents: l.gift?.price_cents ?? null,
    image_url: l.gift?.image_url ?? null,
    business_name: l.gift?.location?.name ?? null,
    hidden_reason: hiddenReason(l.gift, eligible),
  }));
}

/** Replaces an owner's linked Gifts with `giftIds` in that exact order (link, unlink and reorder in one call). Unknown ids refused. */
export async function replaceLinkedGifts(table, ownerCol, ownerId, giftIds) {
  if (!Array.isArray(giftIds) || giftIds.length > 300) throw fail(400, 'invalid_gift_ids');
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ids = [...new Set(giftIds)];
  if (ids.some((g) => !UUID.test(String(g)))) throw fail(400, 'invalid_gift_ids');
  if (ids.length) {
    const { data: found, error } = await supabaseAdmin.from('gifts').select('id').in('id', ids);
    if (error) throw error;
    if ((found ?? []).length !== ids.length) throw fail(400, 'unknown_gift');
  }
  const { error: dErr } = await supabaseAdmin.from(table).delete().eq(ownerCol, ownerId);
  if (dErr) throw dErr;
  if (ids.length) {
    const { error: iErr } = await supabaseAdmin.from(table).insert(ids.map((gift_id, i) => ({ [ownerCol]: ownerId, gift_id, sort_order: (i + 1) * 10 })));
    if (iErr) throw iErr;
  }
}

export async function adminGetOccasionPage(id) {
  const page = await getPageRow(id);
  if (!page) return null;
  return { ...page, gifts: await describeLinkedGifts('give_occasion_page_gifts', 'occasion_page_id', id) };
}

export async function adminCreateOccasionPage(body) {
  const { value, errors } = validateOccasionPage(body);
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (value.display_order === undefined) {
    const { data: last } = await supabaseAdmin.from('give_occasion_pages').select('display_order').order('display_order', { ascending: false }).limit(1).maybeSingle();
    value.display_order = (last?.display_order ?? 0) + 10;
  }
  const { data, error } = await supabaseAdmin.from('give_occasion_pages').insert(value).select(PAGE_FIELDS).single();
  if (error?.code === '23505') throw fail(409, 'duplicate_key', 'This key is already used.', { key: 'duplicate_key' });
  if (missing(error)) throw fail(503, 'occasion_pages_unavailable', 'Occasion pages are available once database migration 229 is applied.');
  if (error) throw error;
  return data;
}

export async function adminUpdateOccasionPage(id, body) {
  const existing = await getPageRow(id);
  if (!existing) throw fail(404, 'not_found');
  const { value, errors } = validateOccasionPage(body, { existing });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (!Object.keys(value).length) return existing;
  const { data, error } = await supabaseAdmin.from('give_occasion_pages').update(value).eq('id', id).select(PAGE_FIELDS).single();
  if (error) throw error;
  return data;
}

/** Replaces the page's linked Gifts with `giftIds` in that exact order (link, unlink and reorder in one server-confirmed call). */
export async function adminSetOccasionGifts(id, giftIds) {
  const page = await getPageRow(id);
  if (!page) throw fail(404, 'not_found');
  await replaceLinkedGifts('give_occasion_page_gifts', 'occasion_page_id', id, giftIds);
  return adminGetOccasionPage(id);
}

/** Gift search for linking: any Gift by title or business name (Admin sees everything, eligibility shown after link). */
export async function adminSearchGifts(q) {
  const term = String(q ?? '').trim().replace(/[%_,()]/g, ' ').slice(0, 60);
  if (term.length < 2) return [];
  const [{ data: byTitle, error: e1 }, { data: locs, error: e2 }] = await Promise.all([
    supabaseAdmin.from('gifts').select('id, type, title_nl, title_en, status, price_cents, image_url, location:locations(name)').or(`title_nl.ilike.%${term}%,title_en.ilike.%${term}%`).limit(20),
    supabaseAdmin.from('locations').select('id').ilike('name', `%${term}%`).limit(20),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  let byBusiness = [];
  if ((locs ?? []).length) {
    const { data, error } = await supabaseAdmin.from('gifts').select('id, type, title_nl, title_en, status, price_cents, image_url, location:locations(name)').in('location_id', locs.map((l) => l.id)).limit(30);
    if (error) throw error;
    byBusiness = data ?? [];
  }
  const seen = new Set();
  return [...(byTitle ?? []), ...byBusiness].filter((g) => !seen.has(g.id) && seen.add(g.id)).slice(0, 30).map((g) => ({
    id: g.id, type: g.type, title_nl: g.title_nl, title_en: g.title_en, status: g.status, price_cents: g.price_cents, image_url: g.image_url, business_name: g.location?.name ?? null,
  }));
}
