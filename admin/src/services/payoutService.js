import { apiFetch } from "@/lib/api";

export const payoutService = {
  // Filters out undefined/null before building the query string — passing
  // e.g. { search: undefined } straight into URLSearchParams stringifies
  // the value as the literal text "undefined" (?search=undefined), which
  // silently matched no vendors. See admin/payouts/page.jsx.
  list: (params = {}) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
    const q = new URLSearchParams(Object.fromEntries(entries)).toString();
    return apiFetch(`/api/admin/payouts${q ? `?${q}` : ""}`);
  },

  getDetail: (partnerId) => apiFetch(`/api/admin/payouts/${partnerId}`),

  verify: (partnerId) =>
    apiFetch(`/api/admin/payouts/${partnerId}/verify`, { method: "POST" }),

  createBatch: (partnerId) =>
    apiFetch(`/api/admin/payouts/${partnerId}/batches`, { method: "POST" }),

  markPaid: (batchId, data) =>
    apiFetch(`/api/admin/payouts/batches/${batchId}/mark-paid`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  cancelBatch: (batchId) =>
    apiFetch(`/api/admin/payouts/batches/${batchId}/cancel`, { method: "POST" }),
};
