import { apiFetch } from "@/lib/api";

/**
 * Direct client request (2026-09-16) — admin moderation of a LIVE
 * business's material profile-field changes (name/category/address/map
 * location). Own service, mirroring onboardingReviewsService.js's shape,
 * since this is a genuinely separate lifecycle from the initial onboarding
 * review — not a variant of it.
 */
export const profileChangesService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/profile-changes${q ? `?${q}` : ""}`);
  },
  get: (id) => apiFetch(`/api/admin/profile-changes/${id}`),
  approve: (id, expectedUpdatedAt) =>
    apiFetch(`/api/admin/profile-changes/${id}/approve`, { method: "POST", body: JSON.stringify({ expected_updated_at: expectedUpdatedAt }) }),
  reject: (id, note) =>
    apiFetch(`/api/admin/profile-changes/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  requestChanges: (id, note) =>
    apiFetch(`/api/admin/profile-changes/${id}/request-changes`, { method: "POST", body: JSON.stringify({ note }) }),
};
