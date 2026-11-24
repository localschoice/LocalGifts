import { apiFetch } from "@/lib/api";

export const placeTipService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/place-tips${q ? `?${q}` : ""}`);
  },

  updateStatus: (id, status) =>
    apiFetch(`/api/admin/place-tips/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  remove: (id) =>
    apiFetch(`/api/admin/place-tips/${id}`, { method: "DELETE" }),
};
