import { placeLabel } from './storeAddress';

/**
 * The header location label (client brief "Header, navigation & logos", 27 Nov 2026):
 *   no selection      -> "Locatie" / "Location"
 *   one city          -> "Haarlem"
 *   a region          -> "Regio Haarlem" / "Haarlem region"
 *   several places    -> "Zandvoort +2" (first remaining place + how many more)
 *   nationwide        -> "Heel Nederland" / "Netherlands"
 * Today the location store holds one point ({ label, lat, lng }), so only the first two occur. The other shapes are read from the same
 * object when the Location Selector supplies them: `{ nationwide: true }`, `{ region: 'Haarlem' }`, `{ places: ['Zandvoort', ...] }`.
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
    const n = tr('hdr.loc.region', '{name} region').replace('{name}', String(point.region).trim());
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
