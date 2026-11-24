import { apiFetch } from "@/lib/api";

export const inquiryService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/inquiries${q ? `?${q}` : ""}`);
  },

  markRead: (id) =>
    apiFetch(`/api/admin/inquiries/${id}/read`, { method: "PATCH" }),

  updateStatus: (id, status) =>
    apiFetch(`/api/admin/inquiries/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
};
