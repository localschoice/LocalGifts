/**
 * Region / place selection (client letter 30 Nov 2026, nationwide location structure).
 *
 * A customer selects a whole region (`areas` row), one place or several places (`cities` rows). Discover, Home and Give send that
 * selection as `area_ids` / `city_ids` (comma separated uuids) and only Gifts / Places whose location lies in it are returned:
 *   area_ids  the location's place belongs to one of these regions (cities.area_id)
 *   city_ids  the location's place is one of these places (locations.city_id)
 * Both given = either one matches. With a region / place selection the "25+ km" wide-area distance cap does not apply (the selection
 * itself is the area); an explicitly chosen radius still does.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "a,b" / ["a","b"] -> unique valid uuids (lower case); anything else is dropped. */
export function parseIdList(value) {
  if (value == null || value === '') return [];
  const parts = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(parts.map((p) => String(p).trim().toLowerCase()).filter((p) => UUID_RE.test(p)))];
}

/** { cityIds, areaIds } from a request query; null when nothing (valid) was selected. */
export function regionSelectionFromQuery(query = {}) {
  const cityIds = parseIdList(query.city_ids);
  const areaIds = parseIdList(query.area_ids);
  return cityIds.length || areaIds.length ? { cityIds, areaIds } : null;
}

export const hasRegionSelection = (sel) => Boolean(sel && ((sel.cityIds?.length ?? 0) + (sel.areaIds?.length ?? 0)) > 0);

/**
 * Does a location fall inside the selection? `place` = { cityId, areaId } of the location (city_id and its city's area_id).
 * No selection = everything matches. A location without a place never matches a selection.
 */
export function inRegionSelection(place, sel) {
  if (!hasRegionSelection(sel)) return true;
  const cityId = place?.cityId ? String(place.cityId).toLowerCase() : null;
  const areaId = place?.areaId ? String(place.areaId).toLowerCase() : null;
  if (cityId && sel.cityIds?.includes(cityId)) return true;
  if (areaId && sel.areaIds?.includes(areaId)) return true;
  return false;
}

/** The place of an embedded `location` row (location.city_id + location.city.area_id). */
export const placeOfLocation = (location) => ({ cityId: location?.city_id ?? null, areaId: location?.city?.area_id ?? null });
