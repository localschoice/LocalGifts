import { apiFetch } from "@/lib/api";

/**
 * Pre-launch QA fix (point 7) — admin moderation of a LIVE Gift's
 * material-field changes (category/price/value/terms/validity). Mirrors
 * profileChangesService.js exactly — this is the Gift-side counterpart of
 * that same lifecycle.
 */
export const giftChangesService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/gift-changes${q ? `?${q}` : ""}`);
  },
  get: (id) => apiFetch(`/api/admin/gift-changes/${id}`),
  approve: (id, expectedUpdatedAt, translationsConfirmed = false) =>
    apiFetch(`/api/admin/gift-changes/${id}/approve`, { method: "POST", body: JSON.stringify({ expected_updated_at: expectedUpdatedAt, translations_confirmed: translationsConfirmed }) }),
  reject: (id, note) =>
    apiFetch(`/api/admin/gift-changes/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  requestChanges: (id, note) =>
    apiFetch(`/api/admin/gift-changes/${id}/request-changes`, { method: "POST", body: JSON.stringify({ note }) }),
};
