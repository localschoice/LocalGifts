import { apiFetch } from "@/lib/api";

export const featuredDealsService = {
  list: () => apiFetch("/api/admin/featured-deals"),

  create: (data) =>
    apiFetch("/api/admin/featured-deals", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/featured-deals/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/featured-deals/${id}/toggle`, { method: "PATCH" }),

  delete: (id) =>
    apiFetch(`/api/admin/featured-deals/${id}`, { method: "DELETE" }),
};
