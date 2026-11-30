import { placeLabel } from './storeAddress';

/**
 * The header location label (client brief "Header, navigation & logos", 27 Nov 2026):
 *   no selection      -> "Locatie" / "Location"
 *   one city          -> "Haarlem"
 *   a region          -> "Regio Haarlem" / "Haarlem Area"
 *   several places    -> "Zandvoort +2" (first remaining place + how many more)
 *   nationwide        -> "Heel Nederland" / "Netherlands"
 * 30 Nov 2026 (nationwide regions, lib/regionSelection.js): the location store holds a whole region `{ region: 'Haarlem' }` (default,
 * "Regio Haarlem" / "Haarlem Area"), one or more places `{ places: ['Zandvoort', ...] }`, or the current location `{ label, lat, lng }`.
 *
 * Returns { name, extra, full }: `name` may be truncated on screen, `extra` ("+2") never is, `full` is the complete accessible label.
 */
export function headerLocationLabel(point, t) {
  const tr = (key, fallback) => (typeof t === 'function' ? t(key, fallback) : fallback);
  if (!point) return { name: tr('hdr.loc.none', 'Location'), extra: '', full: '', empty: true };
  if (point.nationwide) {
    const n = tr('hdr.loc.nationwide', 'Netherlands');
    return { name: n, extra: '', full: n, empty: false };
  }
  if (point.region) {
    // The region's own NL / EN name from the server when the selection carries it (EN "The Hague Area" is not "{name} Area").
    const lang = tr('loc.locale', '');
    const own = lang && point.regionNames?.[lang];
    if (own) return { name: own, extra: '', full: own, empty: false };
    const n = tr('hdr.loc.region', '{name} Area').replace('{name}', String(point.region).trim());
    return { name: n, extra: '', full: n, empty: false };
  }
  const places = Array.isArray(point.places) ? point.places.map((p) => placeLabel(p)).filter(Boolean) : null;
  if (places && places.length > 0) {
    const [first, ...rest] = places;
    return { name: first, extra: rest.length ? `+${rest.length}` : '', full: places.join(', '), empty: false };
  }
  const single = placeLabel(point.label);
  if (!single) return { name: tr('hdr.loc.none', 'Location'), extra: '', full: '', empty: true };
  return { name: single, extra: '', full: single, empty: false };
}

/** The same label as one plain string for page copy ("Popular Gifts in Regio Haarlem"); a current-location point keeps its own label. */
export function selectionDisplayLabel(point, t) {
  if (!point) return null;
  if (point.region || point.nationwide || Array.isArray(point.places)) return headerLocationLabel(point, t).full || null;
  return point.label ?? null;
}
