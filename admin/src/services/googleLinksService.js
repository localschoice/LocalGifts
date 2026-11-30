import { apiFetch } from "@/lib/api";

/** Google listing links (client answer 4, 30 Nov 2026, migration 253): queue, one location's links, approve / reject / unlink. */
export const googleLinksService = {
  list: (status = "pending") => apiFetch(`/api/admin/google-links?status=${encodeURIComponent(status)}`),
  forLocation: (locationId) => apiFetch(`/api/admin/locations/${locationId}/google-links`),
  decide: (linkId, decision, note) => apiFetch(`/api/admin/google-links/${linkId}/decision`, { method: "POST", body: JSON.stringify({ decision, note }) }),
};
