import { apiFetch } from "@/lib/api";

export const initiativeTipService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/initiative-tips${q ? `?${q}` : ""}`);
  },

  updateStatus: (id, status) =>
    apiFetch(`/api/admin/initiative-tips/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  remove: (id) =>
    apiFetch(`/api/admin/initiative-tips/${id}`, { method: "DELETE" }),
};
