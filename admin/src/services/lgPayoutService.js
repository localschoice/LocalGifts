import { apiFetch } from "@/lib/api";

// Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts,
// mirrors services/payoutService.js (LC's own) shape exactly.
export const lgPayoutService = {
  list: (params = {}) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
    const q = new URLSearchParams(Object.fromEntries(entries)).toString();
    return apiFetch(`/api/admin/lg-payouts${q ? `?${q}` : ""}`);
  },

  getDetail: (partnerId) => apiFetch(`/api/admin/lg-payouts/${partnerId}`),

  verify: (partnerId) => apiFetch(`/api/admin/lg-payouts/${partnerId}/verify`, { method: "POST" }),

  reject: (partnerId, note) => apiFetch(`/api/admin/lg-payouts/${partnerId}/reject`, { method: "POST", body: JSON.stringify({ note }) }),

  // Critical Blocker #3 ("Admin must have full manual control over ALL
  // Business data") — admin directly enters/corrects bank details, rather
  // than only ever verify/reject what the business itself typed in.
  adminEditDetails: (partnerId, data) =>
    apiFetch(`/api/admin/lg-payouts/${partnerId}/details`, { method: "PUT", body: JSON.stringify(data) }),

  createBatch: (partnerId) => apiFetch(`/api/admin/lg-payouts/${partnerId}/batches`, { method: "POST" }),

  markPaid: (batchId, data) =>
    apiFetch(`/api/admin/lg-payouts/batches/${batchId}/mark-paid`, { method: "POST", body: JSON.stringify(data) }),

  cancelBatch: (batchId) => apiFetch(`/api/admin/lg-payouts/batches/${batchId}/cancel`, { method: "POST" }),
};
