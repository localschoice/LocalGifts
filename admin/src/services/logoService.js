import { apiFetch } from "@/lib/api";

/** #3 (24 Nov 2026): business Store Page logos - review queue, approve / reject, Admin set / replace / remove (migration 239). */
export const logoService = {
  pending: () => apiFetch("/api/admin/logos/pending"),
  get: (locationId) => apiFetch(`/api/admin/locations/${locationId}/logo`),
  review: (locationId, decision, note) => apiFetch(`/api/admin/locations/${locationId}/logo/review`, { method: "POST", body: JSON.stringify({ decision, note }) }),
  upload: (locationId, file) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetch(`/api/admin/locations/${locationId}/logo`, { method: "POST", body: fd });
  },
  remove: (locationId) => apiFetch(`/api/admin/locations/${locationId}/logo`, { method: "DELETE" }),
};
