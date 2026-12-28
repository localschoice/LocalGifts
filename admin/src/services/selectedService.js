import { apiFetch } from "@/lib/api";

/** Selected · Haarlem 30 (client, 28 Dec 2026): personal invitation links for the 30 prospect businesses, their personal offers and their replies. */
export const selectedService = {
  list: () => apiFetch("/api/admin/selected"),
  issue: (slug, { days, isTest, replace }) =>
    apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/link`, {
      method: "POST",
      body: JSON.stringify({ days, is_test: isTest, replace }),
    }),
  revoke: (id) => apiFetch(`/api/admin/selected/links/${id}/revoke`, { method: "POST" }),
  preview: (slug, { offer = false } = {}) => apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/preview${offer ? "?offer=1" : ""}`),
  changeOffer: (slug, { op, version, months }) =>
    apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/offer`, {
      method: "POST",
      body: JSON.stringify({ op, version, ...(op === "edit" ? { months } : {}) }),
    }),
  offerHistory: (slug) => apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/offer-history`),
  replies: () => apiFetch("/api/admin/selected-replies"),
  updateReply: (id, patch) => apiFetch(`/api/admin/selected-replies/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteTestData: () => apiFetch("/api/admin/selected-test-data", { method: "DELETE" }),
};
