import { apiFetch } from "@/lib/api";

// Module D (docs/PLAN_client_5_priorities.md / API_DOCS.md §37) — Member x
// Location Rank + Engagement engine. Admin-only, read + one manual-correction
// write; the engine itself computes rank/engagement in the background.
export const memberRelationshipsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/member-relationships${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/member-relationships/${id}`),

  // Manual Rank correction — reason is required by the API (400 without it).
  correctRank: (id, { rank, reason }) =>
    apiFetch(`/api/admin/member-relationships/${id}/rank`, {
      method: "PATCH",
      body: JSON.stringify({ rank, reason }),
    }),
};
