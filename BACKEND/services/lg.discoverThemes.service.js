/**
 * Discover theme circles (client brief 04, 30 Nov 2026; migration 251).
 *
 *   Public:  getDiscoverThemes({ areaId, cityId, city, lat, lng }) -> { area, themes }. The region is resolved from the selected area,
 *            else the city, else the nearest city to the reference point, else Haarlem. Only published themes of that region, each with
 *            its posts in Admin order, and only posts whose Gift is LIVE + discoverable, whose photo is still on the Gift and whose
 *            business lies in the region. A theme without such a post is left out (no empty circle).
 *   Admin:   list / get (posts with the reason one is hidden) / create / update (publish, unpublish, order) / delete; gift search inside
 *            the theme's region with every photo of each Gift; add N photos = N posts; reorder posts across Gifts and businesses; edit /
 *            delete one post. The theme thumbnail uses the existing Admin image upload (see routes/admin.js).
 *
 * Gift photos are the Gift's own `images` (jsonb array of URLs, migration 172) with the legacy `image_url` as fallback; a post stores
 * the chosen URL. Every read tolerates migration 251 not being applied yet (public: no themes; Admin: `available: false`).
 * Queries are flat (no embeds) and ordered in JS.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listDiscoverableGiftsByIds } from './lg.public.service.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

export const THEME_FIELDS = 'id, area_id, name_nl, name_en, thumbnail_url, category, published, sort_order, created_at, updated_at';
export const POST_FIELDS = 'id, theme_id, gift_id, photo_url, headline_nl, headline_en, description_nl, description_en, text_position, sort_order, created_at, updated_at';
export const CATEGORIES = ['shops', 'eat_drink', 'experiences', 'services_care'];
export const TEXT_POSITIONS = ['bottom_left', 'top_left'];
export const LIMITS = { name: 40, headline: 80, description: 160, photosPerAdd: 20, postsPerTheme: 100 };
const DEFAULT_AREA_SLUG = 'haarlem-coast';
const CITY_MATCH_KM = 10; // same cap as services/cityResolver.service.js
const AREA_MATCH_KM = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNAVAILABLE = 'Discover themes are available once database migration 251 is applied.';

export const fail = (status, code, message, fields) => Object.assign(new Error(message ?? code), { status, code, fields });
const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /discover_theme/.test(error.message ?? ''));
export const isMediaUrl = (v) => typeof v === 'string' && (/^\/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp)$/i.test(v) || /^https:\/\/[^\s"'<>]+$/i.test(v));
const bySort = (a, b) => (a.sort_order - b.sort_order) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''));

// ─── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** The Gift's own photos in display order: `images`, else the legacy single `image_url`. Duplicates and blanks dropped. */
export function giftPhotos(gift) {
  const list = Array.isArray(gift?.images) && gift.images.length ? gift.images : gift?.image_url ? [gift.image_url] : [];
  return [...new Set(list.filter((u) => typeof u === 'string' && u.trim()))];
}

function km(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat); const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const point = (c) => (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)) ? { lat: Number(c.lat), lng: Number(c.lng) } : null);

function nearest(items, ref, maxKm) {
  let best = null; let bestKm = Infinity;
  for (const it of items) {
    const p = point(it.coordinates);
    if (!p) continue;
    const d = km(ref, p);
    if (d < bestKm) { bestKm = d; best = it; }
  }
  return best && bestKm <= maxKm ? best : null;
}

/** Region (area id) of a business: its city's area, else the area of the nearest active city (<= 10 km) to its coordinates. */
export function areaOfLocation(location, cities) {
  if (!location) return null;
  const byId = location.city_id ? cities.find((c) => c.id === location.city_id) : null;
  if (byId?.area_id) return byId.area_id;
  const p = point(location.coordinates);
  if (!p) return null;
  return nearest(cities.filter((c) => c.is_active !== false), p, CITY_MATCH_KM)?.area_id ?? null;
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/^regio\s+/, '');

/** The selected region: area id, else city id, else city / area name, else the nearest city or area to lat/lng, else Haarlem. */
export function pickArea({ areaId, cityId, city, lat, lng } = {}, areas = [], cities = []) {
  const active = areas.filter((a) => a.is_active !== false);
  if (areaId) { const a = active.find((x) => x.id === areaId); if (a) return a; }
  const areaOfCity = (c) => (c ? active.find((a) => a.id === c.area_id) : null);
  if (cityId) { const a = areaOfCity(cities.find((c) => c.id === cityId)); if (a) return a; }
  if (city) {
    const n = norm(city);
    const a = areaOfCity(cities.find((c) => norm(c.name) === n)) ?? active.find((x) => [x.name, x.slug, x.name_nl, x.name_en, x.label_nl, x.label_en].some((v) => v && norm(v) === n));
    if (a) return a;
  }
  const ref = point({ lat, lng });
  if (ref) {
    const a = areaOfCity(nearest(cities.filter((c) => c.is_active !== false), ref, CITY_MATCH_KM)) ?? nearest(active, ref, AREA_MATCH_KM);
    if (a) return a;
  }
  return active.find((a) => a.slug === DEFAULT_AREA_SLUG) ?? active[0] ?? null;
}

/** Public label of a region in both languages (newer region columns win when they exist). */
export function areaLabel(area) {
  if (!area) return null;
  return { nl: area.name_nl ?? area.label_nl ?? area.name, en: area.name_en ?? area.label_en ?? area.name };
}

/**
 * Why a post is not shown publicly (null = shown). `info` = flat Gift info from loadGiftInfo, `eligible` = Set of LIVE + discoverable
 * Gift ids, `areaId` = the theme's region.
 */
export function postHiddenReason(post, info, eligible, areaId) {
  if (!info) return 'deleted';
  if (!eligible.has(post.gift_id)) {
    if (info.status === 'draft') return 'draft';
    if (info.status === 'paused') return 'paused';
    if (info.status !== 'published') return 'not_published';
    return 'not_live';
  }
  if (!info.photos.includes(post.photo_url)) return 'photo_removed';
  if (info.area_id !== areaId) return 'other_region';
  return null;
}

/** Ring colour: the theme's own category, else the most common category of its visible posts' Gifts (tie = earliest post). */
export function themeCategory(theme, visibleInfos) {
  if (theme.category && CATEGORIES.includes(theme.category)) return theme.category;
  const counts = new Map();
  for (const i of visibleInfos) if (CATEGORIES.includes(i?.category)) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  let best = null;
  for (const [c, n] of counts) if (best === null || n > counts.get(best)) best = c;
  return best;
}

const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? null : undefined);

/** Validates an Admin theme create / update body. Returns { value } or { errors: { field: code } }. `existing` = update. */
export function validateTheme(body, { existing = null, areaIds = null } = {}) {
  const errors = {}; const out = {};
  for (const f of ['name_nl', 'name_en']) {
    if (!existing || body?.[f] !== undefined) {
      const v = typeof body?.[f] === 'string' ? body[f].trim() : '';
      if (!v) errors[f] = 'required';
      else if (v.length > LIMITS.name) errors[f] = 'too_long';
      else out[f] = v;
    }
  }
  if (!existing || body?.area_id !== undefined) {
    const a = String(body?.area_id ?? '');
    if (!UUID_RE.test(a) || (areaIds && !areaIds.includes(a))) errors.area_id = 'invalid_area';
    else out.area_id = a;
  }
  if (body?.thumbnail_url !== undefined) {
    const t = cleanText(body.thumbnail_url, 600) || null;
    if (t && !isMediaUrl(t)) errors.thumbnail_url = 'invalid_media';
    else out.thumbnail_url = t;
  }
  if (body?.category !== undefined) {
    const c = body.category || null;
    if (c && !CATEGORIES.includes(c)) errors.category = 'invalid_category';
    else out.category = c;
  }
  if (body?.published !== undefined) out.published = body.published === true;
  if (body?.sort_order !== undefined) {
    const n = Number(body.sort_order);
    if (!Number.isInteger(n) || n < 0 || n > 100000) errors.sort_order = 'invalid_order';
    else out.sort_order = n;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

/** Validates a post edit (headline / short text NL+EN, text position). Empty text = NULL (headline falls back to the Gift name). */
export function validatePost(body) {
  const errors = {}; const out = {};
  for (const [f, max] of [['headline_nl', LIMITS.headline], ['headline_en', LIMITS.headline], ['description_nl', LIMITS.description], ['description_en', LIMITS.description]]) {
    if (body?.[f] === undefined) continue;
    if (body[f] !== null && typeof body[f] !== 'string') { errors[f] = 'invalid'; continue; }
    const v = (body[f] ?? '').trim();
    if (v.length > max) errors[f] = 'too_long';
    else out[f] = v || null;
  }
  if (body?.text_position !== undefined) {
    if (!TEXT_POSITIONS.includes(body.text_position)) errors.text_position = 'invalid_position';
    else out.text_position = body.text_position;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

// ─── Data loading ─────────────────────────────────────────────────────────────

async function loadGeo() {
  // cities holds ~1620 places nationwide (migration 252): page past PostgREST's 1000-row cap
  const [{ data: areas, error: aErr }, cities] = await Promise.all([
    supabaseAdmin.from('areas').select('*'),
    fetchAllRows(() => supabaseAdmin.from('cities').select('id, name, area_id, coordinates, is_active')),
  ]);
  if (aErr) throw aErr;
  return { areas: areas ?? [], cities: cities ?? [] };
}

/** Flat Gift info by id: titles, status, category, photos, business name and the business's region. */
async function loadGiftInfo(giftIds, cities) {
  const ids = [...new Set(giftIds.filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const gifts = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabaseAdmin.from('gifts').select('id, title_nl, title_en, status, category, type, price_cents, images, image_url, location_id').in('id', ids.slice(i, i + 150));
    if (error) throw error;
    gifts.push(...(data ?? []));
  }
  const locIds = [...new Set(gifts.map((g) => g.location_id).filter(Boolean))];
  const locs = new Map();
  if (locIds.length) {
    const { data, error } = await supabaseAdmin.from('locations').select('id, name, city_id, coordinates').in('id', locIds);
    if (error) throw error;
    for (const l of data ?? []) locs.set(l.id, l);
  }
  for (const g of gifts) {
    const loc = locs.get(g.location_id) ?? null;
    map.set(g.id, {
      id: g.id,
      title_nl: g.title_nl ?? null,
      title_en: g.title_en ?? null,
      status: g.status,
      category: g.category ?? null,
      type: g.type ?? null,
      price_cents: g.price_cents ?? null,
      photos: giftPhotos(g),
      business_name: loc?.name ?? null,
      location_id: g.location_id ?? null,
      area_id: areaOfLocation(loc, cities),
    });
  }
  return map;
}

const eligibleSet = async (ids) => new Set((await listDiscoverableGiftsByIds([...new Set(ids)])).map((g) => g.id));

async function loadPosts(themeIds) {
  if (!themeIds.length) return [];
  const { data, error } = await supabaseAdmin.from('discover_theme_posts').select(POST_FIELDS).in('theme_id', themeIds);
  if (error) throw error;
  return [...(data ?? [])].sort(bySort);
}

const headlineOf = (p, info) => ({
  nl: p.headline_nl || info?.title_nl || info?.title_en || '',
  en: p.headline_en || info?.title_en || info?.title_nl || '',
});

// ─── Public ─────────────────────────────────────────────────────────────────

export async function getDiscoverThemes(params = {}) {
  const geo = await loadGeo();
  const area = pickArea(params, geo.areas, geo.cities);
  const region = area ? { id: area.id, name: areaLabel(area) } : null;
  if (!area) return { area: null, themes: [] };
  const { data: themes, error } = await supabaseAdmin.from('discover_themes').select(THEME_FIELDS).eq('area_id', area.id).eq('published', true);
  if (missing(error)) return { area: region, themes: [] };
  if (error) throw error;
  if (!(themes ?? []).length) return { area: region, themes: [] };
  const posts = await loadPosts(themes.map((t) => t.id));
  const giftIds = posts.map((p) => p.gift_id);
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);

  const out = [];
  for (const t of [...themes].sort(bySort)) {
    const visible = posts.filter((p) => p.theme_id === t.id && postHiddenReason(p, info.get(p.gift_id), eligible, t.area_id) === null);
    if (!visible.length) continue;
    out.push({
      id: t.id,
      name: { nl: t.name_nl, en: t.name_en },
      thumbnail_url: t.thumbnail_url || visible[0].photo_url,
      category: themeCategory(t, visible.map((p) => info.get(p.gift_id))),
      posts: visible.map((p) => {
        const g = info.get(p.gift_id);
        return {
          id: p.id,
          gift_id: p.gift_id,
          photo_url: p.photo_url,
          headline: headlineOf(p, g),
          description: { nl: p.description_nl || null, en: p.description_en || null },
          text_position: TEXT_POSITIONS.includes(p.text_position) ? p.text_position : 'bottom_left',
          business_name: g.business_name,
        };
      }),
    });
  }
  return { area: region, themes: out };
}

// ─── Admin ──────────────────────────────────────────────────────────────────

async function getThemeRow(id) {
  if (!UUID_RE.test(String(id ?? ''))) return null;
  const { data, error } = await supabaseAdmin.from('discover_themes').select(THEME_FIELDS).eq('id', id).maybeSingle();
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

const adminAreas = (areas) => areas.filter((a) => a.is_active !== false).map((a) => ({ id: a.id, name: a.name, label: areaLabel(a), slug: a.slug ?? null }))
  .sort((a, b) => String(a.name).localeCompare(String(b.name)));

export async function adminListThemes() {
  const geo = await loadGeo();
  const { data, error } = await supabaseAdmin.from('discover_themes').select(THEME_FIELDS);
  if (missing(error)) return { available: false, areas: adminAreas(geo.areas), themes: [] };
  if (error) throw error;
  const themes = [...(data ?? [])].sort(bySort);
  const posts = await loadPosts(themes.map((t) => t.id));
  const giftIds = posts.map((p) => p.gift_id);
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);
  const areaName = new Map(geo.areas.map((a) => [a.id, a.name]));
  return {
    available: true,
    areas: adminAreas(geo.areas),
    themes: themes.map((t) => {
      const own = posts.filter((p) => p.theme_id === t.id);
      const visible = own.filter((p) => postHiddenReason(p, info.get(p.gift_id), eligible, t.area_id) === null);
      return {
        ...t,
        area_name: areaName.get(t.area_id) ?? null,
        post_count: own.length,
        available_post_count: visible.length,
        effective_category: themeCategory(t, visible.map((p) => info.get(p.gift_id))),
        preview_thumbnail_url: t.thumbnail_url || visible[0]?.photo_url || own[0]?.photo_url || null,
        // What a visitor in that region sees: published AND >= 1 available post.
        is_visible: t.published === true && visible.length > 0,
      };
    }),
  };
}

export async function adminGetTheme(id) {
  const theme = await getThemeRow(id);
  if (!theme) return null;
  const geo = await loadGeo();
  const posts = await loadPosts([theme.id]);
  const giftIds = posts.map((p) => p.gift_id);
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);
  const area = geo.areas.find((a) => a.id === theme.area_id) ?? null;
  const visibleInfos = [];
  const list = posts.map((p) => {
    const g = info.get(p.gift_id);
    const hidden = postHiddenReason(p, g, eligible, theme.area_id);
    if (!hidden) visibleInfos.push(g);
    return {
      ...p,
      gift_title_nl: g?.title_nl ?? null,
      gift_title_en: g?.title_en ?? null,
      gift_category: g?.category ?? null,
      business_name: g?.business_name ?? null,
      hidden_reason: hidden,
    };
  });
  return {
    ...theme,
    area_name: area?.name ?? null,
    area_label: areaLabel(area),
    effective_category: themeCategory(theme, visibleInfos),
    posts: list,
  };
}

export async function adminCreateTheme(body) {
  const geo = await loadGeo();
  const { value, errors } = validateTheme(body, { areaIds: geo.areas.map((a) => a.id) });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (value.sort_order === undefined) {
    const { data: rows, error: lErr } = await supabaseAdmin.from('discover_themes').select('sort_order');
    if (missing(lErr)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
    if (lErr) throw lErr;
    value.sort_order = Math.max(0, ...(rows ?? []).map((r) => r.sort_order ?? 0)) + 10;
  }
  const { data, error } = await supabaseAdmin.from('discover_themes').insert(value).select(THEME_FIELDS).single();
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

export async function adminUpdateTheme(id, body) {
  const existing = await getThemeRow(id);
  if (!existing) throw fail(404, 'not_found');
  const geo = body?.area_id !== undefined ? await loadGeo() : null;
  const { value, errors } = validateTheme(body, { existing, areaIds: geo ? geo.areas.map((a) => a.id) : null });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (!Object.keys(value).length) return existing;
  const { data, error } = await supabaseAdmin.from('discover_themes').update(value).eq('id', id).select(THEME_FIELDS).single();
  if (error) throw error;
  return data;
}

export async function adminDeleteTheme(id) {
  const existing = await getThemeRow(id);
  if (!existing) throw fail(404, 'not_found');
  const { error: pErr } = await supabaseAdmin.from('discover_theme_posts').delete().eq('theme_id', id);
  if (pErr) throw pErr;
  const { error } = await supabaseAdmin.from('discover_themes').delete().eq('id', id);
  if (error) throw error;
  return { deleted: true };
}

/** LIVE, discoverable Gifts of the theme's region (optionally filtered by Gift or business name), each with every photo. */
export async function adminSearchThemeGifts(themeId, q) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const geo = await loadGeo();
  const { data: published, error } = await supabaseAdmin.from('gifts').select('id').eq('status', 'published');
  if (error) throw error;
  const ids = (published ?? []).map((g) => g.id);
  const [info, eligible] = await Promise.all([loadGiftInfo(ids, geo.cities), eligibleSet(ids)]);
  const term = String(q ?? '').trim().toLowerCase().slice(0, 60);
  const { data: existing, error: eErr } = await supabaseAdmin.from('discover_theme_posts').select('gift_id, photo_url').eq('theme_id', themeId);
  if (eErr) throw eErr;
  const added = new Set((existing ?? []).map((p) => `${p.gift_id}|${p.photo_url}`));
  return [...info.values()]
    .filter((g) => eligible.has(g.id) && g.area_id === theme.area_id && g.photos.length)
    .filter((g) => !term || [g.title_nl, g.title_en, g.business_name].some((v) => v && v.toLowerCase().includes(term)))
    .sort((a, b) => String(a.business_name).localeCompare(String(b.business_name)) || String(a.title_nl ?? a.title_en).localeCompare(String(b.title_nl ?? b.title_en)))
    .slice(0, 40)
    .map((g) => ({
      id: g.id, title_nl: g.title_nl, title_en: g.title_en, type: g.type, price_cents: g.price_cents, category: g.category, business_name: g.business_name,
      photos: g.photos.map((url) => ({ url, added: added.has(`${g.id}|${url}`) })),
    }));
}

/** Adds one post per selected photo of one Gift, at the end of the theme, in the order the photos were given. */
export async function adminAddPosts(themeId, body) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const giftId = String(body?.gift_id ?? '');
  if (!UUID_RE.test(giftId)) throw fail(400, 'invalid_gift');
  const urls = Array.isArray(body?.photo_urls) ? [...new Set(body.photo_urls.map((u) => String(u ?? '')))] : [];
  if (!urls.length || urls.length > LIMITS.photosPerAdd) throw fail(400, 'invalid_photos', 'Choose at least one photo.');
  const geo = await loadGeo();
  const [info, eligible] = await Promise.all([loadGiftInfo([giftId], geo.cities), eligibleSet([giftId])]);
  const g = info.get(giftId);
  if (!g) throw fail(400, 'unknown_gift');
  if (!eligible.has(giftId)) throw fail(409, 'gift_not_live', 'Only a LIVE Gift can be added.');
  if (g.area_id !== theme.area_id) throw fail(409, 'gift_not_in_region', 'This Gift is not in the theme’s region.');
  if (urls.some((u) => !g.photos.includes(u))) throw fail(400, 'unknown_photo', 'Choose photos of this Gift.');
  const own = await loadPosts([themeId]);
  if (own.length + urls.length > LIMITS.postsPerTheme) throw fail(409, 'too_many_posts', `A theme holds at most ${LIMITS.postsPerTheme} posts.`);
  if (own.some((p) => p.gift_id === giftId && urls.includes(p.photo_url))) throw fail(409, 'photo_already_added', 'This photo is already in the theme.');
  const start = Math.max(0, ...own.map((p) => p.sort_order ?? 0));
  const rows = urls.map((photo_url, i) => ({
    theme_id: themeId,
    gift_id: giftId,
    photo_url,
    headline_nl: (g.title_nl || g.title_en || '').slice(0, LIMITS.headline) || null,
    headline_en: (g.title_en || g.title_nl || '').slice(0, LIMITS.headline) || null,
    description_nl: null,
    description_en: null,
    text_position: 'bottom_left',
    sort_order: start + (i + 1) * 10,
  }));
  const { error } = await supabaseAdmin.from('discover_theme_posts').insert(rows);
  if (error) throw error;
  return adminGetTheme(themeId);
}

/** Saves the exact post order (all posts of the theme, any mix of Gifts and businesses). */
export async function adminOrderPosts(themeId, postIds) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const own = await loadPosts([themeId]);
  const ids = Array.isArray(postIds) ? postIds.map(String) : null;
  if (!ids || new Set(ids).size !== ids.length || ids.length !== own.length || !own.every((p) => ids.includes(p.id))) {
    throw fail(400, 'invalid_order', 'Send every post of this theme exactly once.');
  }
  for (const [i, id] of ids.entries()) {
    const want = (i + 1) * 10;
    if (own.find((p) => p.id === id).sort_order === want) continue;
    const { error } = await supabaseAdmin.from('discover_theme_posts').update({ sort_order: want }).eq('id', id).eq('theme_id', themeId);
    if (error) throw error;
  }
  return adminGetTheme(themeId);
}

async function getPostRow(themeId, postId) {
  if (!UUID_RE.test(String(postId ?? ''))) return null;
  const { data, error } = await supabaseAdmin.from('discover_theme_posts').select(POST_FIELDS).eq('id', postId).eq('theme_id', themeId).maybeSingle();
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

/** Edits one post only (headline / short text / text position). */
export async function adminUpdatePost(themeId, postId, body) {
  const post = await getPostRow(themeId, postId);
  if (!post) throw fail(404, 'not_found');
  const { value, errors } = validatePost(body);
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (Object.keys(value).length) {
    const { error } = await supabaseAdmin.from('discover_theme_posts').update(value).eq('id', postId).eq('theme_id', themeId);
    if (error) throw error;
  }
  return adminGetTheme(themeId);
}

export async function adminDeletePost(themeId, postId) {
  const post = await getPostRow(themeId, postId);
  if (!post) throw fail(404, 'not_found');
  const { error } = await supabaseAdmin.from('discover_theme_posts').delete().eq('id', postId).eq('theme_id', themeId);
  if (error) throw error;
  return adminGetTheme(themeId);
}
