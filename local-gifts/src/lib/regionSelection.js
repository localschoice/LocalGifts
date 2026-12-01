/**
 * Location selection (client letter 30 Nov 2026 nationwide structure; brief 1 Dec 2026 #2 "Location & distance selector").
 * Backend: migrations 252 / 255 / 258, GET /api/lg/regions (every region with its places; is_active = Admin activation).
 *
 * The APPLIED selection lives in the `referencePoint` object discoverStore / giveStore already used (lib/appliedLocation.js keeps them
 * in sync and remembers it across visits):
 *   whole region  { kind: 'region', region, regionNames, areaIds: [id], cityIds: [], label, lat, lng }
 *   place(s)      { kind: 'places', places: [names], cityIds: [...], areaIds: [], areaId, label, lat, lng }
 *   current spot  { kind: 'current', label (nearest place), lat, lng, areaId }   (in-coverage device position)
 * lat / lng = the first centre (distance sort reference); the server combines the radius around every selected place (city_ids /
 * area_ids). lib/headerLocation.js turns the same object into the header label.
 *
 * Stable ids for other features (Discover theme circles): discoverStore keeps `areaIds`, `cityIds`, `areaId`, `cityId` at the top level
 * (selectionIds()).
 */

/** Region display name by locale: "Regio Haarlem" / "Haarlem Area" / "The Hague Area" (server names). */
export const regionName = (region, locale) => (locale === 'en' ? region?.name_en : region?.name_nl) || region?.name_nl || region?.name_en || '';

/** The visible, selectable places of a region: Admin switched the place on (Regio Haarlem: exactly 16, migration 258). */
export const activePlaces = (region) => (region?.places ?? []).filter((p) => p.is_active !== false);

/** A region can be chosen when Admin switched it on AND it has active places. */
export const isRegionSelectable = (region) => Boolean(region?.is_active && activePlaces(region).length > 0);

export const isPlaceSelectable = (region, place) => Boolean(isRegionSelectable(region) && place?.is_active !== false);

const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'nl');

/**
 * Compact place list (brief #2, 04): the priority nine of the region (alphabetical), the rest behind "Meer (+n)". Regio Haarlem's nine
 * are the brief's; another region shows its first nine alphabetically. Nine or fewer places: everything, no "Meer".
 */
export const PRIORITY_PLACES = {
  'haarlem-coast': ['Bloemendaal', 'Haarlem', 'Heemstede', 'IJmuiden', 'Overveen', 'Santpoort-Noord', 'Velserbroek', 'Zandvoort', 'Zwanenburg'],
};
export const PREVIEW_COUNT = 9;
export function splitPlaces(region) {
  const all = activePlaces(region).slice().sort(byName);
  if (all.length <= PREVIEW_COUNT) return { all, preview: all, hidden: [] };
  const wanted = PRIORITY_PLACES[region?.slug];
  let preview = wanted ? all.filter((p) => wanted.includes(p.name)) : [];
  if (preview.length < PREVIEW_COUNT) preview = [...preview, ...all.filter((p) => !preview.includes(p))].slice(0, PREVIEW_COUNT).sort(byName);
  const hidden = all.filter((p) => !preview.includes(p));
  return { all, preview, hidden };
}

/** Locked areas shown before "Bekijk alle regio's" (brief: Alkmaar, Amsterdam, The Hague). */
export const LOCKED_PREVIEW_SLUGS = ['alkmaar-north-coast', 'amsterdam-area', 'the-hague-coast'];
export const LOCKED_PREVIEW_COUNT = 3;

/** Active areas first (alphabetical), then the not-yet-active ones (alphabetical, by short name). */
export function orderRegions(regions) {
  const sorted = (regions ?? []).slice().sort((a, b) => String(a.short_name).localeCompare(String(b.short_name), 'nl'));
  return { active: sorted.filter(isRegionSelectable), inactive: sorted.filter((r) => !isRegionSelectable(r)) };
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Search (brief #2, 05), case- and accent-insensitive, over every configured area and its places (also hidden ones):
 *   active area name match  -> the area with all its places
 *   active place match      -> the area with only the matching places
 *   inactive area / place   -> only the locked parent area (never its places)
 * Returns { active: [{ region, places, regionMatch }], inactive: [region] }, alphabetical within each group.
 */
export function searchLocations(regions, query) {
  const q = fold(query);
  const { active, inactive } = orderRegions(regions);
  if (!q) return { active: [], inactive: [] };
  const hit = (text) => fold(text).includes(q);
  const regionHit = (r) => hit(r.name_nl) || hit(r.name_en) || hit(r.short_name);
  const activeOut = [];
  for (const r of active) {
    const all = activePlaces(r).slice().sort(byName);
    if (regionHit(r)) { activeOut.push({ region: r, places: all, regionMatch: true }); continue; }
    const places = all.filter((p) => hit(p.name));
    if (places.length) activeOut.push({ region: r, places, regionMatch: false });
  }
  const inactiveOut = inactive.filter((r) => regionHit(r) || (r.places ?? []).some((p) => hit(p.name)));
  return { active: activeOut, inactive: inactiveOut };
}

const centreOf = (region) => region?.coordinates ?? activePlaces(region).find((p) => p.lat != null) ?? null;

/** The whole region as an applied selection. */
export function regionSelection(region) {
  const c = centreOf(region);
  return {
    kind: 'region',
    region: region.short_name,
    // the server's own names, so the header shows exactly "Regio Den Haag" / "The Hague Area" (lib/headerLocation.js)
    regionNames: { nl: region.name_nl ?? null, en: region.name_en ?? null },
    areaIds: [region.id],
    cityIds: [],
    label: region.short_name,
    lat: c?.lat ?? null,
    lng: c?.lng ?? null,
  };
}

/** One or more places of ONE region as an applied selection; [] = null. */
export function placesSelection(places, region) {
  const list = (places ?? []).filter(Boolean).slice().sort(byName);
  if (!list.length) return null;
  const first = list.find((p) => p.lat != null) ?? list[0];
  return {
    kind: 'places',
    places: list.map((p) => p.name),
    cityIds: list.map((p) => p.id),
    areaIds: [],
    areaId: region?.id ?? null,
    label: list.map((p) => p.name).join(', '),
    lat: first?.lat ?? null,
    lng: first?.lng ?? null,
  };
}

/** Haversine distance in km (current-location coverage check). */
export function kmBetween(a, b) {
  const R = 6371; const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A device position counts as "in coverage" within this distance of a selectable place (same cap as the server's city resolver). */
export const COVERAGE_KM = 10;

/** { region, place } nearest to a position among the selectable places, or null when nothing is within COVERAGE_KM. */
export function coverageAt(regions, lat, lng) {
  let best = null;
  for (const r of regions ?? []) {
    if (!isRegionSelectable(r)) continue;
    for (const p of activePlaces(r)) {
      if (p.lat == null || p.lng == null) continue;
      const km = kmBetween({ lat, lng }, p);
      if (!best || km < best.km) best = { region: r, place: p, km };
    }
  }
  return best && best.km <= COVERAGE_KM ? best : null;
}

/** The device position as an applied selection (label = the nearest place, so the header stays compact). */
export function currentSelection({ lat, lng }, coverage) {
  return { kind: 'current', label: coverage.place.name, lat, lng, areaId: coverage.region.id, areaIds: [], cityIds: [] };
}

/** Top-level ids the store keeps next to the selection. */
export function selectionIds(point) {
  const areaIds = Array.isArray(point?.areaIds) ? point.areaIds : [];
  const cityIds = Array.isArray(point?.cityIds) ? point.cityIds : [];
  return {
    areaIds,
    cityIds,
    areaId: areaIds[0] ?? point?.areaId ?? null,
    cityId: cityIds.length === 1 ? cityIds[0] : null,
  };
}

/** API params for the selection: area_ids / city_ids as csv (the server's centres); {} for a current-location point. */
export function selectionParams(point) {
  const { areaIds, cityIds } = selectionIds(point);
  const out = {};
  if (areaIds.length) out.area_ids = areaIds.join(',');
  if (cityIds.length) out.city_ids = cityIds.join(',');
  return out;
}

export const isAreaSelection = (point) => point?.kind === 'region' || point?.kind === 'places';

/** The default: the whole first selectable region (Regio Haarlem), or null when none is active / loaded. */
export function defaultRegionSelection(regions) {
  const { active } = orderRegions(regions);
  const pick = active.find((r) => r.slug === 'haarlem-coast') ?? active[0];
  return pick ? regionSelection(pick) : null;
}

/** A place by id (with its region). */
export function findPlace(regions, placeId) {
  for (const region of regions ?? []) {
    const place = (region.places ?? []).find((p) => p.id === placeId);
    if (place) return { region, place };
  }
  return null;
}

/**
 * Brief #2, 02: a saved / stored selection is re-checked against the current regions. A whole region that is still selectable stays;
 * of a place selection the still-selectable places of its (one) region stay (all of them = the whole region); a current-location point
 * stays while it is in coverage. Anything else -> null (caller restores the default Haarlem).
 */
export function validateSelection(point, regions) {
  if (!point || !regions?.length) return null;
  if (point.kind === 'region') {
    const r = regions.find((x) => (point.areaIds ?? []).includes(x.id));
    return r && isRegionSelectable(r) ? regionSelection(r) : null;
  }
  if (point.kind === 'places') {
    const found = (point.cityIds ?? []).map((id) => findPlace(regions, id)).filter((f) => f && isPlaceSelectable(f.region, f.place));
    if (!found.length) return null;
    const region = found[0].region;
    const places = found.filter((f) => f.region.id === region.id).map((f) => f.place);
    return places.length === activePlaces(region).length ? regionSelection(region) : placesSelection(places, region);
  }
  if (point.kind === 'current' && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
    const cov = coverageAt(regions, point.lat, point.lng);
    return cov ? currentSelection(point, cov) : null;
  }
  return null;
}

/** The applied selection as a draft for the selector: { mode: 'places', areaId, ids: [] } or { mode: 'current', point }. */
export function draftFromSelection(point, regions) {
  if (point?.kind === 'current') return { mode: 'current', point };
  if (point?.kind === 'region') {
    const r = regions?.find((x) => (point.areaIds ?? []).includes(x.id));
    return r ? { mode: 'places', areaId: r.id, ids: activePlaces(r).map((p) => p.id) } : { mode: 'places', areaId: null, ids: [] };
  }
  if (point?.kind === 'places') return { mode: 'places', areaId: point.areaId ?? findPlace(regions, point.cityIds?.[0])?.region.id ?? null, ids: [...(point.cityIds ?? [])] };
  return { mode: 'places', areaId: null, ids: [] };
}

/** The draft as an applied selection (all places of the region = the whole region); null = not a valid draft (Apply disabled). */
export function selectionFromDraft(draft, regions) {
  if (draft?.mode === 'current') return draft.point ?? null;
  const region = regions?.find((r) => r.id === draft?.areaId);
  if (!region || !isRegionSelectable(region)) return null;
  const places = activePlaces(region).filter((p) => draft.ids.includes(p.id));
  if (!places.length) return null;
  return places.length === activePlaces(region).length ? regionSelection(region) : placesSelection(places, region);
}
