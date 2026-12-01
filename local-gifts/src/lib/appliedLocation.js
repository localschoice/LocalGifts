/**
 * One central applied location + distance (brief 1 Dec 2026 #2, 08). Applying in the selector (any entry point: header, Discover,
 * Filters, Give) writes the same selection and radius to discoverStore (header, Home, Discover Gifts / Places, theme circles) and
 * giveStore (Give results), and remembers it in localStorage so the next visit restores the last applied selection (02).
 * Nothing else (search, categories, occasion, other filters, sort, the current page) is touched.
 */
import { useDiscoverStore } from '@/stores/discoverStore';
import { useGiveStore } from '@/stores/giveStore';

export const LOCATION_STORAGE_KEY = 'lg-location-v1';

export function loadSavedLocation() {
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && parsed.point ? { point: parsed.point, radiusKm: parsed.radiusKm ?? null } : null;
  } catch {
    return null;
  }
}

function saveLocation(point, radiusKm) {
  try {
    window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify({ point, radiusKm: radiusKm ?? null }));
  } catch {
    // private mode / storage blocked: the selection still applies for this visit
  }
}

/** Apply a selection + radius everywhere (null radius = the existing "25-50 km" default). */
export function applyLocation(point, radiusKm, { remember = true } = {}) {
  if (!point) return;
  const radius = radiusKm ?? null;
  const d = useDiscoverStore.getState();
  d.setReferencePoint(point);
  d.setRadiusKm(radius);
  const g = useGiveStore.getState();
  g.applyReferencePoint(point, { nearMe: point.kind === 'current' });
  g.setRadiusKm(radius);
  if (remember) saveLocation(point, radius);
}
