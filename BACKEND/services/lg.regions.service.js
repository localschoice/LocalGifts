/**
 * The nationwide region / place structure for the LocalGifts location selector (client letter 30 Nov 2026, migration 252).
 *
 * Reuses the shared LC tables: `areas` = region ("Regio Haarlem" / "Haarlem Area"), `cities` = place (city, town or village).
 * A region is selectable when Admin switched it on (areas.is_active); a place when its region AND the place are on. Inactive regions
 * and their places are still returned (shown, searchable, not selectable), so activating a region in Admin needs no development.
 *
 * Before migration 252 is applied (no name_nl / name_en / municipality columns, the 12 old LC areas all is_active = true) the old rule
 * is used: only the LC live area 'haarlem-coast' is selectable, names come from `name`.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

const LIVE_AREA_SLUG_BEFORE_252 = 'haarlem-coast';
const CACHE_MS = 60_000;
let cache = null; // { at, value }

const missingColumn = (error) => error && (error.code === '42703' || /column .* does not exist|schema cache/i.test(error.message ?? ''));

/** "Regio Haarlem" -> "Haarlem"; old LC names ("Haarlem & Coast", "Rotterdam Area") -> the city part. */
export function regionShortName(nameNl, nameEn) {
  const base = String(nameNl || nameEn || '').trim();
  if (/^regio\s+/i.test(base)) return base.replace(/^regio\s+/i, '').trim();
  const en = String(nameEn || '').trim();
  if (/\s+area$/i.test(en)) return en.replace(/\s+area$/i, '').trim();
  return base.replace(/\s*&.*$/, '').replace(/\s+(area|hills|dunes|coast)$/i, '').trim() || base;
}

// The Netherlands (incl. the Wadden islands and Zuid-Limburg). A place outside it (e.g. the old test city "Lahore") is never offered.
const inNetherlands = (co) => co && co.lat >= 50.7 && co.lat <= 53.7 && co.lng >= 3.2 && co.lng <= 7.3;

const coordsOf = (c) => {
  const lat = Number(c?.lat);
  const lng = Number(c?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

// Every row (PostgREST stops at 1000 rows; the nationwide place list is larger), with the pre-252 column set as fallback.
async function selectWithFallback(table, full, basic) {
  try {
    return { rows: await fetchAllRows(() => supabaseAdmin.from(table).select(full)), migrated: true };
  } catch (error) {
    if (!missingColumn(error)) throw error;
    return { rows: await fetchAllRows(() => supabaseAdmin.from(table).select(basic)), migrated: false };
  }
}

/** Pure shaping (exported for tests). */
export function shapeRegions(areaRows, cityRows, { migrated = true } = {}) {
  const placesByArea = new Map();
  for (const c of cityRows ?? []) {
    const co = coordsOf(c.coordinates);
    if (co && !inNetherlands(co)) continue;
    if (!placesByArea.has(c.area_id)) placesByArea.set(c.area_id, []);
    placesByArea.get(c.area_id).push({
      id: c.id,
      name: c.name,
      municipality: c.municipality ?? null,
      lat: co?.lat ?? null,
      lng: co?.lng ?? null,
      is_active: c.is_active !== false,
    });
  }
  const regions = (areaRows ?? []).map((a) => {
    const nameNl = a.name_nl || a.name;
    const nameEn = a.name_en || a.name;
    const isActive = migrated ? a.is_active === true : a.slug === LIVE_AREA_SLUG_BEFORE_252 && a.is_active !== false;
    const places = (placesByArea.get(a.id) ?? []).sort((x, y) => x.name.localeCompare(y.name, 'nl'));
    return {
      id: a.id,
      slug: a.slug,
      name_nl: nameNl,
      name_en: nameEn,
      short_name: regionShortName(a.name_nl, a.name_en || a.name),
      is_active: isActive,
      coordinates: coordsOf(a.coordinates),
      places,
    };
  });
  return regions.sort((x, y) => x.short_name.localeCompare(y.short_name, 'nl'));
}

/** Every region with its places (cached for a minute; Admin changes show up within that time). */
export async function getRegions({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const [areas, cities] = await Promise.all([
    selectWithFallback('areas', 'id, name, slug, name_nl, name_en, is_active, coordinates', 'id, name, slug, is_active, coordinates'),
    selectWithFallback('cities', 'id, name, area_id, is_active, coordinates, municipality', 'id, name, area_id, is_active, coordinates'),
  ]);
  const value = shapeRegions(areas.rows, cities.rows, { migrated: areas.migrated });
  cache = { at: Date.now(), value };
  return value;
}

export function clearRegionsCache() { cache = null; }

/**
 * Brief 1 Dec 2026 (#2): results combine the radius around EVERY selected place. The centres of a selection: the selected places
 * (city_ids) and every active place of a selected region (area_ids). Only selectable places count - a place or region that is switched
 * off (or a stale id) never becomes a centre, so a locked area cannot be reached through an old link or saved state. Pure (tests).
 */
export function centresForSelection(regions, sel) {
  if (!sel) return [];
  const cityIds = new Set((sel.cityIds ?? []).map((x) => String(x).toLowerCase()));
  const areaIds = new Set((sel.areaIds ?? []).map((x) => String(x).toLowerCase()));
  const out = [];
  for (const r of regions ?? []) {
    if (!r.is_active) continue;
    const wholeRegion = areaIds.has(String(r.id).toLowerCase());
    for (const p of r.places ?? []) {
      if (p.is_active === false || p.lat == null || p.lng == null) continue;
      if (wholeRegion || cityIds.has(String(p.id).toLowerCase())) out.push({ lat: p.lat, lng: p.lng, id: p.id });
    }
  }
  return out;
}

export async function resolveSelectionCentres(sel) {
  if (!sel || ((sel.cityIds?.length ?? 0) + (sel.areaIds?.length ?? 0)) === 0) return [];
  return centresForSelection(await getRegions(), sel);
}
