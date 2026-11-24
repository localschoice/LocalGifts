import { apiFetch } from "@/lib/api";

export const contactService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/contact${q ? `?${q}` : ""}`);
  },

  markRead: (id) =>
    apiFetch(`/api/admin/contact/${id}/read`, { method: "PATCH" }),
};
