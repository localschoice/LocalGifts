/**
 * Ontdek story circles (#6), shoppable collections (#10) and Gift video slides (#9). Client brief 1 Dec 2026; migrations 251 + 259.
 * (Stored as "themes": one theme = one story circle + one collection page.)
 *
 *   Public:  getDiscoverThemes({ areaId, cityId, city, lat, lng, kidsGiftIds }) -> { area, themes }. The region is resolved from the selected area,
 *            else the city, else the nearest city to the reference point, else Haarlem. Only published (active) stories of that region,
 *            each with its slides in Admin order, and only slides whose Gift is LIVE + discoverable, whose photo / video is still on the
 *            Gift and whose business lies in the region. A story without such a slide is left out (no empty circle).
 *            getCollection(slug, { kidsGiftIds }) -> the collection page header (title, description, cover) + its ordered Gift ids, or null when the
 *            story is not active. The Gift cards themselves come from the Discover listing (listPublishedGifts with `giftIds`), so
 *            location, distance and sorting work exactly as on Ontdek.
 *   Admin:   list / get (slides + collection Gifts with the reason one is hidden) / create / update (activate, deactivate, order, cover,
 *            description) / delete / Reset now; gift search inside the story's region with every photo and the video of each Gift;
 *            add N media = N slides; reorder slides across Gifts and businesses; edit / delete one slide; set the collection Gifts.
 *   Video:   pruneRemovedVideoSlides(giftId) removes slides of a video the Gift no longer has (called after a Gift edit is written);
 *            a story left without a slide is deactivated.
 *
 * Viewing status lives in the visitor's browser; the server only hands out `view_version` (content_version), bumped on a slide added /
 * replaced (content update) and on Admin "Reset now" (manual), so every saved status for an older version starts fresh.
 * Every read tolerates migration 259 (and 251) not being applied yet. Queries are flat (no embeds) and ordered in JS.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listDiscoverableGiftsByIds } from './lg.public.service.js';
import { fetchAllRows } from '../lib/supabasePaging.js';
import { getPlaybackUrl } from './wrapped.video.service.js';
import { giftVideoEnabled } from './business.giftVideo.service.js';

const THEME_BASE = 'id, area_id, name_nl, name_en, thumbnail_url, category, published, sort_order, created_at, updated_at';
const THEME_259 = `${THEME_BASE}, description_nl, description_en, slug, cover_post_id, content_version, last_reset_at, last_reset_type`;
const POST_BASE = 'id, theme_id, gift_id, photo_url, headline_nl, headline_en, description_nl, description_en, text_position, sort_order, created_at, updated_at';
const POST_259 = `${POST_BASE}, media_type`;
export const CATEGORIES = ['shops', 'eat_drink', 'experiences', 'services_care'];
export const THEME_CATEGORIES = [...CATEGORIES, 'mixed'];
export const TEXT_POSITIONS = ['bottom_left', 'top_right'];
export const MEDIA_TYPES = ['photo', 'video'];
export const LIMITS = { name: 40, headline: 80, description: 160, collectionDescription: 200, photosPerAdd: 20, postsPerTheme: 100, collectionGifts: 100 };
const DEFAULT_AREA_SLUG = 'haarlem-coast';
const CITY_MATCH_KM = 10; // same cap as services/cityResolver.service.js
const AREA_MATCH_KM = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UNAVAILABLE = 'Discover themes are available once database migration 251 is applied.';
const NEEDS_259 = 'This needs database migration 259.';

export const fail = (status, code, message, fields) => Object.assign(new Error(message ?? code), { status, code, fields });
const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /discover_theme/.test(error.message ?? ''));
const missingColumn = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist|schema cache/i.test(error.message ?? ''));
export const isMediaUrl = (v) => typeof v === 'string' && (/^\/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp)$/i.test(v) || /^https:\/\/[^\s"'<>]+$/i.test(v));
const bySort = (a, b) => (a.sort_order - b.sort_order) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''));

// ─── Migration 259 probe (cached; a "not yet" answer is re-checked after 30 s) ──
let schema = { ok: null, at: 0 };
async function has259() {
  if (schema.ok === true) return true;
  if (schema.ok === false && Date.now() - schema.at < 30_000) return false;
  const { error } = await supabaseAdmin.from('discover_themes').select('slug, content_version').limit(1);
  schema = { ok: !error, at: Date.now() };
  return schema.ok;
}
/** Tests only: force the 259 probe result (null = probe again). */
export function __setSchema259(ok) { schema = { ok, at: Date.now() }; }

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

/** A post's media type (rows from before migration 259 are photos). */
export const mediaOf = (post) => (post?.media_type === 'video' ? 'video' : 'photo');
/** Rows from before migration 259 may still say top_left: that position is now top right. */
export const positionOf = (post) => (post?.text_position === 'bottom_left' || !post?.text_position ? 'bottom_left' : 'top_right');

/**
 * Why a slide is not shown publicly (null = shown). `info` = flat Gift info from loadGiftInfo, `eligible` = Set of LIVE + discoverable
 * Gift ids, `areaId` = the story's region.
 */
export function postHiddenReason(post, info, eligible, areaId) {
  if (!info) return 'deleted';
  if (!eligible.has(post.gift_id)) {
    if (info.status === 'draft') return 'draft';
    if (info.status === 'paused') return 'paused';
    if (info.status !== 'published') return 'not_published';
    return 'not_live';
  }
  if (mediaOf(post) === 'video') {
    if (!giftVideoEnabled()) return 'video_disabled'; // Gift video switched off: video slides are hidden, never deleted
    if (!info.video_url || info.video_url !== post.photo_url) return 'video_removed';
  } else if (!info.photos.includes(post.photo_url)) return 'photo_removed';
  if (info.area_id !== areaId) return 'other_region';
  return null;
}

/** Why a collection Gift is not shown publicly (null = shown, subject to the visitor's location / distance). */
export function giftHiddenReason(giftId, info, eligible, areaId) {
  return postHiddenReason({ gift_id: giftId, photo_url: info?.photos?.[0] ?? '', media_type: 'photo' }, info ? { ...info, photos: info.photos.length ? info.photos : [''] } : info, eligible, areaId);
}

/** Ring colour: the story's own category (or the purple mixed indicator), else the most common category of its visible slides' Gifts. */
export function themeCategory(theme, visibleInfos) {
  if (theme.category && THEME_CATEGORIES.includes(theme.category)) return theme.category;
  const counts = new Map();
  for (const i of visibleInfos) if (CATEGORIES.includes(i?.category)) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  let best = null;
  for (const [c, n] of counts) if (best === null || n > counts.get(best)) best = c;
  return best;
}

/**
 * The circle / collection cover: the chosen slide when it is a visible photo, else an uploaded image, else the first visible photo
 * slide, else the first photo of the first visible slide's Gift (a story of only videos). null = nothing to show.
 */
export function coverOf(theme, visiblePosts, info) {
  const chosen = theme.cover_post_id ? visiblePosts.find((p) => p.id === theme.cover_post_id && mediaOf(p) === 'photo') : null;
  if (chosen) return chosen.photo_url;
  if (theme.thumbnail_url) return theme.thumbnail_url;
  const photo = visiblePosts.find((p) => mediaOf(p) === 'photo');
  if (photo) return photo.photo_url;
  const first = visiblePosts[0];
  return first ? info.get(first.gift_id)?.photos?.[0] ?? null : null;
}

/** A readable, URL-safe slug ("Ontbijt op bed" -> "ontbijt-op-bed"). */
export function slugify(text) {
  const s = String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s || 'collectie';
}
/** The first free slug: base, base-2, base-3, ... */
export function uniqueSlug(base, taken) {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? null : undefined);

/** Validates an Admin story create / update body. Returns { value } or { errors: { field: code } }. `existing` = update. */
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
    if (c && !THEME_CATEGORIES.includes(c)) errors.category = 'invalid_category';
    else out.category = c;
  }
  for (const f of ['description_nl', 'description_en']) {
    if (body?.[f] === undefined) continue;
    if (body[f] !== null && typeof body[f] !== 'string') { errors[f] = 'invalid'; continue; }
    const v = (body[f] ?? '').trim();
    if (v.length > LIMITS.collectionDescription) errors[f] = 'too_long';
    else out[f] = v || null;
  }
  if (body?.cover_post_id !== undefined) {
    const c = body.cover_post_id || null;
    if (c && !UUID_RE.test(String(c))) errors.cover_post_id = 'invalid_cover';
    else out.cover_post_id = c;
  }
  if (body?.published !== undefined) out.published = body.published === true;
  if (body?.sort_order !== undefined) {
    const n = Number(body.sort_order);
    if (!Number.isInteger(n) || n < 0 || n > 100000) errors.sort_order = 'invalid_order';
    else out.sort_order = n;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

/** Validates a slide edit (headline / short text NL+EN, text position). Empty text = NULL (headline falls back to the Gift name). */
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
    const p = body.text_position === 'top_left' ? 'top_right' : body.text_position; // older Admin builds
    if (!TEXT_POSITIONS.includes(p)) errors.text_position = 'invalid_position';
    else out.text_position = p;
  }
  return Object.keys(errors).length ? { errors } : { value: out };
}

// ─── Data loading ─────────────────────────────────────────────────────────────

async function loadGeo() {
  // cities holds the nationwide places (migrations 252 / 255): page past PostgREST's 1000-row cap
  const [{ data: areas, error: aErr }, cities] = await Promise.all([
    supabaseAdmin.from('areas').select('*'),
    fetchAllRows(() => supabaseAdmin.from('cities').select('id, name, area_id, coordinates, is_active')),
  ]);
  if (aErr) throw aErr;
  return { areas: areas ?? [], cities: cities ?? [] };
}

const GIFT_INFO_FIELDS = 'id, title_nl, title_en, status, category, type, price_cents, images, image_url, location_id';

/** Flat Gift info by id: titles, status, category, photos, video, business name + approved logo and the business's region. */
async function loadGiftInfo(giftIds, cities) {
  const ids = [...new Set(giftIds.filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const gifts = [];
  let withVideo = true;
  for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150);
    let { data, error } = await supabaseAdmin.from('gifts').select(withVideo ? `${GIFT_INFO_FIELDS}, video_url` : GIFT_INFO_FIELDS).in('id', part);
    if (withVideo && missingColumn(error)) { // before migration 259
      withVideo = false;
      ({ data, error } = await supabaseAdmin.from('gifts').select(GIFT_INFO_FIELDS).in('id', part));
    }
    if (error) throw error;
    gifts.push(...(data ?? []));
  }
  const locIds = [...new Set(gifts.map((g) => g.location_id).filter(Boolean))];
  const locs = new Map();
  if (locIds.length) {
    let { data, error } = await supabaseAdmin.from('locations').select('id, name, city_id, coordinates, logo_url').in('id', locIds);
    if (missingColumn(error)) ({ data, error } = await supabaseAdmin.from('locations').select('id, name, city_id, coordinates').in('id', locIds));
    if (error) throw error;
    for (const l of data ?? []) locs.set(l.id, l);
  }
  const videoUrls = [...new Set(gifts.map((g) => g.video_url).filter(Boolean))];
  const durations = new Map();
  if (videoUrls.length) {
    const { data, error } = await supabaseAdmin.from('gift_media_videos').select('url, duration_seconds, status').in('url', videoUrls);
    if (!error) for (const v of data ?? []) if (v.status === 'ready') durations.set(v.url, Number(v.duration_seconds) || null);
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
      video_url: g.video_url ?? null,
      video_duration: g.video_url ? durations.get(g.video_url) ?? null : null,
      business_name: loc?.name ?? null,
      business_logo_url: loc?.logo_url ?? null,
      location_id: g.location_id ?? null,
      area_id: areaOfLocation(loc, cities),
    });
  }
  return map;
}

const eligibleSet = async (ids) => new Set((await listDiscoverableGiftsByIds([...new Set(ids)])).map((g) => g.id));

async function loadPosts(themeIds, v259) {
  if (!themeIds.length) return [];
  const { data, error } = await supabaseAdmin.from('discover_theme_posts').select(v259 ? POST_259 : POST_BASE).in('theme_id', themeIds);
  if (error) throw error;
  return [...(data ?? [])].sort(bySort);
}

/** Collection Gift ids per story in Admin order; before migration 259 the slides' Gifts in slide order. */
async function loadCollectionGiftIds(themeIds, posts, v259) {
  const out = new Map(themeIds.map((id) => [id, []]));
  if (!themeIds.length) return out;
  if (v259) {
    const { data, error } = await supabaseAdmin.from('discover_theme_gifts').select('theme_id, gift_id, sort_order, created_at').in('theme_id', themeIds);
    if (!error) {
      for (const r of [...(data ?? [])].sort(bySort)) out.get(r.theme_id)?.push(r.gift_id);
      return out;
    }
    if (!missing(error)) throw error;
  }
  for (const p of posts) { const list = out.get(p.theme_id); if (list && !list.includes(p.gift_id)) list.push(p.gift_id); }
  return out;
}

const headlineOf = (p, info) => ({
  nl: p.headline_nl || info?.title_nl || info?.title_en || '',
  en: p.headline_en || info?.title_en || info?.title_nl || '',
});
const descriptionOf = (t) => ({ nl: t.description_nl || null, en: t.description_en || null });

async function selectThemes(build) {
  const v259 = await has259();
  const res = await build(v259 ? THEME_259 : THEME_BASE);
  if (v259 && missingColumn(res.error)) { schema = { ok: false, at: Date.now() }; return { ...(await build(THEME_BASE)), v259: false }; }
  return { ...res, v259 };
}

// ─── Public ─────────────────────────────────────────────────────────────────

// LocalGifts for Kids: at most 9 story rings, each with the slides of at most 5 Gifts (client handoff V2.0).
export const KIDS_LIMITS = Object.freeze({ themes: 9, giftsPerTheme: 5 });

/** Kids: keep the slides of the first `max` distinct Gifts in slide order (several slides of one Gift count once). */
export function capSlidesToGifts(posts, max) {
  const gifts = new Set();
  return posts.filter((p) => {
    if (gifts.has(p.gift_id)) return true;
    if (gifts.size >= max) return false;
    gifts.add(p.gift_id);
    return true;
  });
}

/**
 * `params.kidsGiftIds` (a Set, LocalGifts for Kids): only slides of those Gifts, at most KIDS_LIMITS.giftsPerTheme Gifts per ring and
 * KIDS_LIMITS.themes rings; a ring left without a slide is dropped (as in the regular world).
 */
export async function getDiscoverThemes(params = {}) {
  const kidsGiftIds = params.kidsGiftIds ?? null;
  const geo = await loadGeo();
  const area = pickArea(params, geo.areas, geo.cities);
  const region = area ? { id: area.id, name: areaLabel(area) } : null;
  if (!area) return { area: null, themes: [] };
  const { data: themes, error, v259 } = await selectThemes((f) => supabaseAdmin.from('discover_themes').select(f).eq('area_id', area.id).eq('published', true));
  if (missing(error)) return { area: region, themes: [] };
  if (error) throw error;
  if (!(themes ?? []).length) return { area: region, themes: [] };
  const allPosts = await loadPosts(themes.map((t) => t.id), v259);
  const posts = kidsGiftIds ? allPosts.filter((p) => kidsGiftIds.has(p.gift_id)) : allPosts;
  if (kidsGiftIds && !posts.length) return { area: region, themes: [] };
  const giftIds = posts.map((p) => p.gift_id);
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);

  const out = [];
  for (const t of [...themes].sort(bySort)) {
    if (kidsGiftIds && out.length >= KIDS_LIMITS.themes) break;
    let visible = posts.filter((p) => p.theme_id === t.id && postHiddenReason(p, info.get(p.gift_id), eligible, t.area_id) === null);
    if (kidsGiftIds) visible = capSlidesToGifts(visible, KIDS_LIMITS.giftsPerTheme);
    if (!visible.length) continue;
    const slides = [];
    for (const p of visible) {
      const g = info.get(p.gift_id);
      const media = mediaOf(p);
      slides.push({
        id: p.id,
        gift_id: p.gift_id,
        media_type: media,
        photo_url: media === 'video' ? await getPlaybackUrl(p.photo_url) : p.photo_url,
        video_duration: media === 'video' ? g.video_duration : null,
        headline: headlineOf(p, g),
        description: { nl: p.description_nl || null, en: p.description_en || null },
        text_position: positionOf(p),
        business_name: g.business_name,
        business: { name: g.business_name, logo_url: g.business_logo_url, location_id: g.location_id },
      });
    }
    const cover = coverOf(t, visible, info);
    out.push({
      id: t.id,
      slug: t.slug ?? null,
      name: { nl: t.name_nl, en: t.name_en },
      description: descriptionOf(t),
      thumbnail_url: cover,
      cover_url: cover,
      category: themeCategory(t, visible.map((p) => info.get(p.gift_id))),
      view_version: Number(t.content_version ?? 1),
      posts: slides,
    });
  }
  return { area: region, themes: out };
}

/**
 * One active story's collection page: header data + its Gift ids in Admin order, restricted to Gifts that are LIVE and in the story's
 * region (the visitor's location / distance is applied by the listing). null = unknown slug or not active (not public).
 */
export async function getCollection(slug, { kidsGiftIds = null } = {}) {
  const s = String(slug ?? '').toLowerCase();
  if (!SLUG_RE.test(s) || s.length > 80) return null;
  if (!(await has259())) return null;
  const { data: theme, error } = await supabaseAdmin.from('discover_themes').select(THEME_259).eq('slug', s).maybeSingle();
  if (missing(error) || missingColumn(error)) return null;
  if (error) throw error;
  if (!theme || theme.published !== true) return null;
  const geo = await loadGeo();
  let posts = await loadPosts([theme.id], true);
  let ids = (await loadCollectionGiftIds([theme.id], posts, true)).get(theme.id) ?? [];
  // Kids: only Kids-approved Gifts, for the Gift list and for the slides the cover / ring colour are taken from.
  if (kidsGiftIds) { ids = ids.filter((id) => kidsGiftIds.has(id)); posts = posts.filter((p) => kidsGiftIds.has(p.gift_id)); }
  const all = [...new Set([...ids, ...posts.map((p) => p.gift_id)])];
  const [info, eligible] = await Promise.all([loadGiftInfo(all, geo.cities), eligibleSet(all)]);
  const visiblePosts = posts.filter((p) => postHiddenReason(p, info.get(p.gift_id), eligible, theme.area_id) === null);
  const giftIds = ids.filter((id) => giftHiddenReason(id, info.get(id), eligible, theme.area_id) === null);
  const area = geo.areas.find((a) => a.id === theme.area_id) ?? null;
  return {
    id: theme.id,
    slug: theme.slug,
    name: { nl: theme.name_nl, en: theme.name_en },
    description: descriptionOf(theme),
    cover_url: coverOf(theme, visiblePosts, info) ?? (giftIds[0] ? info.get(giftIds[0])?.photos?.[0] ?? null : null),
    category: themeCategory(theme, [...visiblePosts.map((p) => info.get(p.gift_id)), ...giftIds.map((id) => info.get(id))]),
    area: area ? { id: area.id, name: areaLabel(area) } : null,
    gift_ids: giftIds,
  };
}

// ─── Admin ──────────────────────────────────────────────────────────────────

async function getThemeRow(id) {
  if (!UUID_RE.test(String(id ?? ''))) return null;
  const { data, error, v259 } = await selectThemes((f) => supabaseAdmin.from('discover_themes').select(f).eq('id', id).maybeSingle());
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data ? { ...data, __v259: v259 } : null;
}
const strip = ({ __v259: _v, ...row }) => row;

const adminAreas = (areas) => areas.filter((a) => a.is_active !== false).map((a) => ({ id: a.id, name: a.name, label: areaLabel(a), slug: a.slug ?? null }))
  .sort((a, b) => String(a.name).localeCompare(String(b.name)));

export async function adminListThemes() {
  const geo = await loadGeo();
  const { data, error, v259 } = await selectThemes((f) => supabaseAdmin.from('discover_themes').select(f));
  if (missing(error)) return { available: false, stories_v2: false, areas: adminAreas(geo.areas), themes: [] };
  if (error) throw error;
  const themes = [...(data ?? [])].sort(bySort);
  const posts = await loadPosts(themes.map((t) => t.id), v259);
  const collections = await loadCollectionGiftIds(themes.map((t) => t.id), posts, v259);
  const giftIds = [...posts.map((p) => p.gift_id), ...[...collections.values()].flat()];
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);
  const areaName = new Map(geo.areas.map((a) => [a.id, a.name]));
  return {
    available: true,
    stories_v2: v259,
    areas: adminAreas(geo.areas),
    themes: themes.map((t) => {
      const own = posts.filter((p) => p.theme_id === t.id);
      const visible = own.filter((p) => postHiddenReason(p, info.get(p.gift_id), eligible, t.area_id) === null);
      const collection = collections.get(t.id) ?? [];
      return {
        ...t,
        area_name: areaName.get(t.area_id) ?? null,
        post_count: own.length,
        available_post_count: visible.length,
        collection_gift_count: collection.length,
        available_collection_gift_count: collection.filter((id) => giftHiddenReason(id, info.get(id), eligible, t.area_id) === null).length,
        effective_category: themeCategory(t, visible.map((p) => info.get(p.gift_id))),
        preview_thumbnail_url: coverOf(t, visible, info) || own.find((p) => mediaOf(p) === 'photo')?.photo_url || null,
        // What a visitor in that region sees: active AND >= 1 available slide.
        is_visible: t.published === true && visible.length > 0,
      };
    }),
  };
}

export async function adminGetTheme(id) {
  const row = await getThemeRow(id);
  if (!row) return null;
  const v259 = row.__v259; const theme = strip(row);
  const geo = await loadGeo();
  const posts = await loadPosts([theme.id], v259);
  const collection = (await loadCollectionGiftIds([theme.id], posts, v259)).get(theme.id) ?? [];
  const giftIds = [...posts.map((p) => p.gift_id), ...collection];
  const [info, eligible] = await Promise.all([loadGiftInfo(giftIds, geo.cities), eligibleSet(giftIds)]);
  const area = geo.areas.find((a) => a.id === theme.area_id) ?? null;
  const visible = [];
  const list = [];
  for (const p of posts) {
    const g = info.get(p.gift_id);
    const hidden = postHiddenReason(p, g, eligible, theme.area_id);
    if (!hidden) visible.push(p);
    const media = mediaOf(p);
    list.push({
      ...p,
      media_type: media,
      text_position: positionOf(p),
      preview_url: media === 'video' ? await getPlaybackUrl(p.photo_url) : p.photo_url,
      video_duration: media === 'video' ? g?.video_duration ?? null : null,
      gift_title_nl: g?.title_nl ?? null,
      gift_title_en: g?.title_en ?? null,
      gift_category: g?.category ?? null,
      business_name: g?.business_name ?? null,
      business_logo_url: g?.business_logo_url ?? null,
      hidden_reason: hidden,
    });
  }
  return {
    ...theme,
    stories_v2: v259,
    area_name: area?.name ?? null,
    area_label: areaLabel(area),
    effective_category: themeCategory(theme, visible.map((p) => info.get(p.gift_id))),
    cover_url: coverOf(theme, visible, info),
    public_path: theme.slug ? `/collections/${theme.slug}` : null,
    posts: list,
    collection_gifts: collection.map((gid) => {
      const g = info.get(gid);
      return {
        gift_id: gid,
        title_nl: g?.title_nl ?? null,
        title_en: g?.title_en ?? null,
        business_name: g?.business_name ?? null,
        image_url: g?.photos?.[0] ?? null,
        hidden_reason: giftHiddenReason(gid, g, eligible, theme.area_id),
      };
    }),
  };
}

async function freeSlug(name, exceptId = null) {
  const base = slugify(name);
  const { data, error } = await supabaseAdmin.from('discover_themes').select('id, slug');
  if (error) throw error;
  return uniqueSlug(base, (data ?? []).filter((r) => r.id !== exceptId && r.slug).map((r) => r.slug));
}

export async function adminCreateTheme(body) {
  const geo = await loadGeo();
  const { value, errors } = validateTheme(body, { areaIds: geo.areas.map((a) => a.id) });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  delete value.cover_post_id; // a new story has no slides yet
  const v259 = await has259();
  if (!v259) {
    if (value.category === 'mixed' || value.description_nl || value.description_en) throw fail(409, 'needs_migration_259', NEEDS_259);
    delete value.description_nl; delete value.description_en;
  }
  if (value.sort_order === undefined) {
    const { data: rows, error: lErr } = await supabaseAdmin.from('discover_themes').select('sort_order');
    if (missing(lErr)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
    if (lErr) throw lErr;
    value.sort_order = Math.max(0, ...(rows ?? []).map((r) => r.sort_order ?? 0)) + 10;
  }
  if (v259) value.slug = await freeSlug(value.name_nl);
  const { data, error } = await supabaseAdmin.from('discover_themes').insert(value).select(v259 ? THEME_259 : THEME_BASE).single();
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

export async function adminUpdateTheme(id, body) {
  const row = await getThemeRow(id);
  if (!row) throw fail(404, 'not_found');
  const v259 = row.__v259; const existing = strip(row);
  const geo = body?.area_id !== undefined ? await loadGeo() : null;
  const { value, errors } = validateTheme(body, { existing, areaIds: geo ? geo.areas.map((a) => a.id) : null });
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (!v259 && (value.category === 'mixed' || value.description_nl || value.description_en || value.cover_post_id)) throw fail(409, 'needs_migration_259', NEEDS_259);
  if (!v259) { delete value.description_nl; delete value.description_en; delete value.cover_post_id; }
  // One cover: choosing a slide clears an uploaded image and the other way round.
  if (value.cover_post_id) {
    const own = await loadPosts([id], true);
    const p = own.find((x) => x.id === value.cover_post_id);
    if (!p || mediaOf(p) !== 'photo') throw fail(400, 'validation_failed', 'Choose a photo slide of this story.', { cover_post_id: 'invalid_cover' });
    value.thumbnail_url = null;
  } else if (v259 && value.thumbnail_url) value.cover_post_id = null;
  if (!Object.keys(value).length) return existing;
  const { data, error } = await supabaseAdmin.from('discover_themes').update(value).eq('id', id).select(v259 ? THEME_259 : THEME_BASE).single();
  if (error) throw error;
  return data;
}

/** "Reset now": every visitor sees the story as new again (viewing status reset), content unchanged. */
export async function adminResetTheme(id) {
  const row = await getThemeRow(id);
  if (!row) throw fail(404, 'not_found');
  if (!row.__v259) throw fail(409, 'needs_migration_259', NEEDS_259);
  const { data, error } = await supabaseAdmin.from('discover_themes')
    .update({ content_version: Number(row.content_version ?? 1) + 1, last_reset_at: new Date().toISOString(), last_reset_type: 'manual' })
    .eq('id', id).select(THEME_259).single();
  if (error) throw error;
  return data;
}

async function bumpContentVersion(theme) {
  if (!theme.__v259) return;
  const { error } = await supabaseAdmin.from('discover_themes')
    .update({ content_version: Number(theme.content_version ?? 1) + 1, last_reset_at: new Date().toISOString(), last_reset_type: 'content_update' })
    .eq('id', theme.id);
  if (error) throw error;
}

export async function adminDeleteTheme(id) {
  const existing = await getThemeRow(id);
  if (!existing) throw fail(404, 'not_found');
  if (existing.__v259) {
    await supabaseAdmin.from('discover_themes').update({ cover_post_id: null }).eq('id', id);
    const { error: gErr } = await supabaseAdmin.from('discover_theme_gifts').delete().eq('theme_id', id);
    if (gErr && !missing(gErr)) throw gErr;
  }
  const { error: pErr } = await supabaseAdmin.from('discover_theme_posts').delete().eq('theme_id', id);
  if (pErr) throw pErr;
  const { error } = await supabaseAdmin.from('discover_themes').delete().eq('id', id);
  if (error) throw error;
  return { deleted: true };
}

/** LIVE, discoverable Gifts of the story's region (optionally filtered by Gift or business name), each with every photo and its video. */
export async function adminSearchThemeGifts(themeId, q) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const geo = await loadGeo();
  const { data: published, error } = await supabaseAdmin.from('gifts').select('id').eq('status', 'published');
  if (error) throw error;
  const ids = (published ?? []).map((g) => g.id);
  const [info, eligible] = await Promise.all([loadGiftInfo(ids, geo.cities), eligibleSet(ids)]);
  const term = String(q ?? '').trim().toLowerCase().slice(0, 60);
  const posts = await loadPosts([themeId], theme.__v259);
  const added = new Set(posts.map((p) => `${p.gift_id}|${p.photo_url}`));
  const collection = new Set(((await loadCollectionGiftIds([themeId], posts, theme.__v259)).get(themeId)) ?? []);
  const found = [...info.values()]
    .filter((g) => eligible.has(g.id) && g.area_id === theme.area_id)
    .filter((g) => !term || [g.title_nl, g.title_en, g.business_name].some((v) => v && v.toLowerCase().includes(term)))
    .sort((a, b) => String(a.business_name).localeCompare(String(b.business_name)) || String(a.title_nl ?? a.title_en).localeCompare(String(b.title_nl ?? b.title_en)))
    .slice(0, 40);
  const out = [];
  for (const g of found) {
    out.push({
      id: g.id, title_nl: g.title_nl, title_en: g.title_en, type: g.type, price_cents: g.price_cents, category: g.category, business_name: g.business_name,
      in_collection: collection.has(g.id),
      photos: g.photos.map((url) => ({ url, added: added.has(`${g.id}|${url}`) })),
      video: g.video_url && theme.__v259 && giftVideoEnabled() ? { url: g.video_url, preview_url: await getPlaybackUrl(g.video_url), duration_seconds: g.video_duration, added: added.has(`${g.id}|${g.video_url}`) } : null,
    });
  }
  return out;
}

async function appendCollectionGift(themeId, giftId) {
  const { data, error } = await supabaseAdmin.from('discover_theme_gifts').select('gift_id, sort_order').eq('theme_id', themeId);
  if (missing(error)) return;
  if (error) throw error;
  if ((data ?? []).some((r) => r.gift_id === giftId)) return;
  const max = Math.max(0, ...(data ?? []).map((r) => r.sort_order ?? 0));
  const { error: iErr } = await supabaseAdmin.from('discover_theme_gifts').insert({ theme_id: themeId, gift_id: giftId, sort_order: max + 10 });
  if (iErr && iErr.code !== '23505') throw iErr;
}

/**
 * Adds one slide per selected photo (and the Gift's video, when `video_url` is given) of one Gift, at the end of the story, in the order
 * given (photos first, then the video). The Gift joins the collection when it is not in it yet. New content resets every visitor's status.
 */
export async function adminAddPosts(themeId, body) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const giftId = String(body?.gift_id ?? '');
  if (!UUID_RE.test(giftId)) throw fail(400, 'invalid_gift');
  const urls = Array.isArray(body?.photo_urls) ? [...new Set(body.photo_urls.map((u) => String(u ?? '')))] : [];
  const videoUrl = body?.video_url ? String(body.video_url) : null;
  if ((!urls.length && !videoUrl) || urls.length > LIMITS.photosPerAdd) throw fail(400, 'invalid_photos', 'Choose at least one photo.');
  if (videoUrl && !theme.__v259) throw fail(409, 'needs_migration_259', NEEDS_259);
  if (videoUrl && !giftVideoEnabled()) throw fail(403, 'video_disabled', 'Gift video is not available yet.');
  const geo = await loadGeo();
  const [info, eligible] = await Promise.all([loadGiftInfo([giftId], geo.cities), eligibleSet([giftId])]);
  const g = info.get(giftId);
  if (!g) throw fail(400, 'unknown_gift');
  if (!eligible.has(giftId)) throw fail(409, 'gift_not_live', 'Only a LIVE Gift can be added.');
  if (g.area_id !== theme.area_id) throw fail(409, 'gift_not_in_region', 'This Gift is not in the story’s region.');
  if (urls.some((u) => !g.photos.includes(u))) throw fail(400, 'unknown_photo', 'Choose photos of this Gift.');
  if (videoUrl && videoUrl !== g.video_url) throw fail(400, 'unknown_video', 'Choose the video of this Gift.');
  const own = await loadPosts([themeId], theme.__v259);
  const media = [...urls.map((u) => ({ url: u, type: 'photo' })), ...(videoUrl ? [{ url: videoUrl, type: 'video' }] : [])];
  if (own.length + media.length > LIMITS.postsPerTheme) throw fail(409, 'too_many_posts', `A story holds at most ${LIMITS.postsPerTheme} slides.`);
  if (own.some((p) => p.gift_id === giftId && media.some((m) => m.url === p.photo_url))) throw fail(409, 'photo_already_added', 'This photo is already in the story.');
  const start = Math.max(0, ...own.map((p) => p.sort_order ?? 0));
  const rows = media.map((m, i) => ({
    theme_id: themeId,
    gift_id: giftId,
    photo_url: m.url,
    ...(theme.__v259 ? { media_type: m.type } : {}),
    headline_nl: (g.title_nl || g.title_en || '').slice(0, LIMITS.headline) || null,
    headline_en: (g.title_en || g.title_nl || '').slice(0, LIMITS.headline) || null,
    description_nl: null,
    description_en: null,
    text_position: 'bottom_left',
    sort_order: start + (i + 1) * 10,
  }));
  const { error } = await supabaseAdmin.from('discover_theme_posts').insert(rows);
  if (error) throw error;
  if (theme.__v259) {
    await appendCollectionGift(themeId, giftId);
    await bumpContentVersion(theme);
  }
  return adminGetTheme(themeId);
}

/** Saves the exact slide order (all slides of the story, any mix of Gifts and businesses). Order changes never reset viewing status. */
export async function adminOrderPosts(themeId, postIds) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  const own = await loadPosts([themeId], theme.__v259);
  const ids = Array.isArray(postIds) ? postIds.map(String) : null;
  if (!ids || new Set(ids).size !== ids.length || ids.length !== own.length || !own.every((p) => ids.includes(p.id))) {
    throw fail(400, 'invalid_order', 'Send every slide of this story exactly once.');
  }
  for (const [i, id] of ids.entries()) {
    const want = (i + 1) * 10;
    if (own.find((p) => p.id === id).sort_order === want) continue;
    const { error } = await supabaseAdmin.from('discover_theme_posts').update({ sort_order: want }).eq('id', id).eq('theme_id', themeId);
    if (error) throw error;
  }
  return adminGetTheme(themeId);
}

/** Replaces the collection's Gifts with `giftIds` in that exact order. Each must be a LIVE Gift of the story's region when added. */
export async function adminSetCollectionGifts(themeId, giftIds) {
  const theme = await getThemeRow(themeId);
  if (!theme) throw fail(404, 'not_found');
  if (!theme.__v259) throw fail(409, 'needs_migration_259', NEEDS_259);
  if (!Array.isArray(giftIds) || giftIds.length > LIMITS.collectionGifts) throw fail(400, 'invalid_gift_ids');
  const ids = [...new Set(giftIds.map(String))];
  if (ids.some((g) => !UUID_RE.test(g))) throw fail(400, 'invalid_gift_ids');
  const { data: current, error: cErr } = await supabaseAdmin.from('discover_theme_gifts').select('gift_id').eq('theme_id', themeId);
  if (cErr) throw cErr;
  const had = new Set((current ?? []).map((r) => r.gift_id));
  const added = ids.filter((g) => !had.has(g));
  if (added.length) {
    const geo = await loadGeo();
    const [info, eligible] = await Promise.all([loadGiftInfo(added, geo.cities), eligibleSet(added)]);
    for (const g of added) {
      const i = info.get(g);
      if (!i) throw fail(400, 'unknown_gift');
      if (!eligible.has(g)) throw fail(409, 'gift_not_live', 'Only a LIVE Gift can be added.');
      if (i.area_id !== theme.area_id) throw fail(409, 'gift_not_in_region', 'This Gift is not in the story’s region.');
    }
  }
  const { error: dErr } = await supabaseAdmin.from('discover_theme_gifts').delete().eq('theme_id', themeId);
  if (dErr) throw dErr;
  if (ids.length) {
    const { error: iErr } = await supabaseAdmin.from('discover_theme_gifts').insert(ids.map((gift_id, i) => ({ theme_id: themeId, gift_id, sort_order: (i + 1) * 10 })));
    if (iErr) throw iErr;
  }
  return adminGetTheme(themeId);
}

async function getPostRow(themeId, postId, v259) {
  if (!UUID_RE.test(String(postId ?? ''))) return null;
  const { data, error } = await supabaseAdmin.from('discover_theme_posts').select(v259 ? POST_259 : POST_BASE).eq('id', postId).eq('theme_id', themeId).maybeSingle();
  if (missing(error)) throw fail(503, 'discover_themes_unavailable', UNAVAILABLE);
  if (error) throw error;
  return data;
}

/** Edits one slide only (headline / short text / text position). */
export async function adminUpdatePost(themeId, postId, body) {
  const v259 = await has259();
  const post = await getPostRow(themeId, postId, v259);
  if (!post) throw fail(404, 'not_found');
  const { value, errors } = validatePost(body);
  if (errors) throw fail(400, 'validation_failed', 'Fix the highlighted fields.', errors);
  if (!v259 && value.text_position === 'top_right') value.text_position = 'top_left'; // before migration 259 the column still says top_left
  if (Object.keys(value).length) {
    const { error } = await supabaseAdmin.from('discover_theme_posts').update(value).eq('id', postId).eq('theme_id', themeId);
    if (error) throw error;
  }
  return adminGetTheme(themeId);
}

export async function adminDeletePost(themeId, postId) {
  const v259 = await has259();
  const post = await getPostRow(themeId, postId, v259);
  if (!post) throw fail(404, 'not_found');
  const { error } = await supabaseAdmin.from('discover_theme_posts').delete().eq('id', postId).eq('theme_id', themeId);
  if (error) throw error;
  return adminGetTheme(themeId);
}

/**
 * #9: after a Gift's video changed or was removed, its old video slides go (other slides, order and Gift links stay). A story left without
 * any slide is deactivated; a cover pointing at a removed slide falls back automatically (ON DELETE SET NULL + coverOf). A replaced video is
 * never added to stories by itself. Never throws (a Gift edit must not fail on this).
 */
export async function pruneRemovedVideoSlides(giftId) {
  try {
    if (!UUID_RE.test(String(giftId ?? '')) || !(await has259())) return { removed: 0 };
    const { data: gift, error: gErr } = await supabaseAdmin.from('gifts').select('id, video_url').eq('id', giftId).maybeSingle();
    if (gErr || !gift) return { removed: 0 };
    const { data: slides, error } = await supabaseAdmin.from('discover_theme_posts').select('id, theme_id, photo_url, media_type').eq('gift_id', giftId);
    if (error) return { removed: 0 };
    const stale = (slides ?? []).filter((p) => p.media_type === 'video' && p.photo_url !== gift.video_url);
    if (!stale.length) return { removed: 0 };
    const { error: dErr } = await supabaseAdmin.from('discover_theme_posts').delete().in('id', stale.map((p) => p.id));
    if (dErr) return { removed: 0 };
    const themeIds = [...new Set(stale.map((p) => p.theme_id))];
    const { data: left } = await supabaseAdmin.from('discover_theme_posts').select('id, theme_id').in('theme_id', themeIds);
    const remaining = new Set((left ?? []).map((p) => p.theme_id));
    const empty = themeIds.filter((t) => !remaining.has(t));
    if (empty.length) await supabaseAdmin.from('discover_themes').update({ published: false }).in('id', empty);
    return { removed: stale.length, deactivated: empty.length };
  } catch {
    return { removed: 0 };
  }
}
