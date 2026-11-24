import { apiFetch } from "@/lib/api";

/** Give Admin (track 02) — TASK 3: Gift Detail + Give Settings. */
export const giveGiftService = {
  // Direct user request — the Gifts directory list. `URLSearchParams`
  // stringifies `undefined` as the literal string "undefined" (a real JS
  // quirk), so an omitted `search` param was silently becoming
  // `?search=undefined` and matching nothing — strip nullish values first.
  list: (params = {}) => {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    );
    const q = new URLSearchParams(clean).toString();
    return apiFetch(`/api/admin/give/gifts${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/give/gifts/${id}`),

  updateBaseFields: (id, data) =>
    apiFetch(`/api/admin/give/gifts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  setStatus: (id, status) =>
    apiFetch(`/api/admin/give/gifts/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),

  setOccasions: (id, occasionIds) =>
    apiFetch(`/api/admin/give/gifts/${id}/occasions`, { method: "PUT", body: JSON.stringify({ occasion_ids: occasionIds }) }),

};
