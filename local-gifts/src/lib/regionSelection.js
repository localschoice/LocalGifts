/**
 * Region / place selection (client letter 30 Nov 2026, nationwide location structure; backend migration 252, GET /api/lg/regions).
 *
 * The selection lives in the same `referencePoint` object the app already used for location (discoverStore / giveStore), extended:
 *   whole region  { kind: 'region', region: 'Haarlem', areaIds: [id], cityIds: [], label: 'Haarlem', lat, lng }
 *   place(s)      { kind: 'places', places: ['Haarlem', 'Zandvoort'], cityIds: [...], areaIds: [], areaId, label, lat, lng }
 *   current spot  { label, lat, lng }  (no kind: "Use my current location", distance based as before)
 * lat / lng stay the distance reference (region centre / first place / the device position). lib/headerLocation.js turns the same
 * object into the header label ("Regio Haarlem", "Haarlem", "Haarlem +2").
 *
 * Stable ids for other features (Discover theme circles): discoverStore also keeps `areaIds`, `cityIds`, `areaId` (the region of the
 * selection) and `cityId` (the one selected place) at the top level, derived by `selectionIds()`.
 */

/** Region display name by locale: "Regio Haarlem" / "Haarlem Area". */
export const regionName = (region, locale) => (locale === 'en' ? region?.name_en : region?.name_nl) || region?.name_nl || region?.name_en || '';

/** A region is selectable when Admin switched it on; a place when its region and the place are on. */
export const isPlaceSelectable = (region, place) => Boolean(region?.is_active && place?.is_active !== false);

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** The whole region as a selection. */
export function regionSelection(region) {
  const c = region?.coordinates ?? (region?.places ?? []).find((p) => p.lat != null) ?? null;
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

/** One or more places (all of one or more regions) as a selection; [] = null (nothing selected). */
export function placesSelection(places, regions = []) {
  const list = (places ?? []).filter(Boolean);
  if (!list.length) return null;
  const first = list.find((p) => p.lat != null) ?? list[0];
  const areaOf = (p) => p.areaId ?? regions.find((r) => r.places?.some((x) => x.id === p.id))?.id ?? null;
  return {
    kind: 'places',
    places: list.map((p) => p.name),
    cityIds: list.map((p) => p.id),
    areaIds: [],
    areaId: areaOf(list[0]),
    label: list.map((p) => p.name).join(', '),
    lat: first?.lat ?? null,
    lng: first?.lng ?? null,
  };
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

/** API params for the selection (Discover / Home / Give): area_ids / city_ids as csv; {} for a current-location point. */
export function selectionParams(point) {
  const { areaIds, cityIds } = selectionIds(point);
  const out = {};
  if (areaIds.length) out.area_ids = areaIds.join(',');
  if (cityIds.length) out.city_ids = cityIds.join(',');
  return out;
}

export const isAreaSelection = (point) => point?.kind === 'region' || point?.kind === 'places';

/** Is this region / place part of the selection? */
export const isRegionSelected = (point, region) => point?.kind === 'region' && (point.areaIds ?? []).includes(region?.id);
export const isPlaceSelected = (point, place) => point?.kind === 'places' && (point.cityIds ?? []).includes(place?.id);

/**
 * Search over every region and place (also inactive ones: they are shown, not selectable). Matches the region name (NL + EN + short
 * name), the place name and the place's municipality, accent- and case-insensitive. Returns { regions, places } with places as
 * { region, place }, best matches first (exact, then starts-with, then contains), at most `limit` places.
 */
export function searchRegions(regions, query, { limit = 40 } = {}) {
  const q = fold(query);
  if (!q) return { regions: regions ?? [], places: [] };
  const rank = (text) => {
    const t = fold(text);
    if (!t) return null;
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    if (t.split(/[\s-]+/).some((w) => w.startsWith(q))) return 2;
    if (t.includes(q)) return 3;
    return null;
  };
  const best = (...texts) => texts.map(rank).filter((r) => r != null).sort((a, b) => a - b)[0] ?? null;
  const matchedRegions = (regions ?? []).filter((r) => best(r.name_nl, r.name_en, r.short_name) != null);
  const places = [];
  for (const region of regions ?? []) {
    for (const place of region.places ?? []) {
      const byName = best(place.name);
      const byMunicipality = best(place.municipality);
      const r = byName ?? (byMunicipality != null ? byMunicipality + 4 : null);
      if (r != null) places.push({ region, place, r });
    }
  }
  places.sort((a, b) => a.r - b.r || Number(b.region.is_active) - Number(a.region.is_active) || a.place.name.localeCompare(b.place.name, 'nl'));
  return { regions: matchedRegions, places: places.slice(0, limit).map(({ region, place }) => ({ region, place })) };
}

/** The default selection: the whole first active region (Regio Haarlem today), or null when none is active / loaded. */
export function defaultRegionSelection(regions) {
  const active = (regions ?? []).filter((r) => r.is_active);
  const pick = active.find((r) => r.slug === 'haarlem-coast') ?? active[0];
  return pick ? regionSelection(pick) : null;
}

/** A place by id (with its region), for a saved preference or a stored id. */
export function findPlace(regions, placeId) {
  for (const region of regions ?? []) {
    const place = (region.places ?? []).find((p) => p.id === placeId);
    if (place) return { region, place };
  }
  return null;
}
