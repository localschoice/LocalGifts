import { apiFetch } from "@/lib/api";

export const cityService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/cities${q ? `?${q}` : ""}`);
  },

  create: (data) =>
    apiFetch("/api/admin/cities", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/cities/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/cities/${id}/toggle`, { method: "PATCH" }),

  remove: (id) =>
    apiFetch(`/api/admin/cities/${id}`, { method: "DELETE" }),
};
