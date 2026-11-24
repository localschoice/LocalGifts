/**
 * Admin address search through the backend's Google Places endpoints (19 Nov 2026: replaces the direct OpenStreetMap/Nominatim calls).
 * Suggestions keep the shape the forms already read ({ display_name, lat, lon, place_id }); a Google suggestion has no coordinates
 * until it is picked, so resolveAddress() fetches them (same session token = one billed Google session).
 */
import { apiFetch } from "@/lib/api";

let session = null;
const newSession = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export async function searchAddresses(q) {
  if (!q || q.trim().length < 3) return [];
  session ??= newSession();
  const rows = await apiFetch(`/api/geocode/search?q=${encodeURIComponent(q.trim())}&session=${encodeURIComponent(session)}&lang=en`);
  return (rows ?? []).map((r) => ({ display_name: r.label, lat: r.lat, lon: r.lng, place_id: r.place_id ?? `${r.lat},${r.lng}` }));
}

/** The picked suggestion with coordinates, or null when Google could not resolve it. */
export async function resolveAddress(item) {
  if (item.lat != null && item.lon != null) return item;
  const s = session; session = null;
  try {
    const p = await apiFetch(`/api/geocode/place/${encodeURIComponent(item.place_id)}${s ? `?session=${encodeURIComponent(s)}` : ""}`);
    return p?.lat != null ? { ...item, display_name: p.label || item.display_name, lat: p.lat, lon: p.lng } : null;
  } catch {
    return null;
  }
}
