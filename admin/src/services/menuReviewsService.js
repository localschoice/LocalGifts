import { apiFetch } from "@/lib/api";

/** A4 Structured Menu review. Its own lifecycle, unrelated to the business + first-Gift review. */
export const menuReviewsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/menu-reviews${q ? `?${q}` : ""}`);
  },
  get: (id) => apiFetch(`/api/admin/menu-reviews/${id}`),
  approve: (id, expectedHash) =>
    apiFetch(`/api/admin/menu-reviews/${id}/approve`, { method: "POST", body: JSON.stringify({ expected_content_hash: expectedHash }) }),
  requestChanges: (id, feedback, expectedHash) =>
    apiFetch(`/api/admin/menu-reviews/${id}/request-changes`, { method: "POST", body: JSON.stringify({ feedback, expected_content_hash: expectedHash }) }),
};
