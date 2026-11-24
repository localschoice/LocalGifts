import { apiFetch } from "@/lib/api";

export const areaService = {
  list: () => apiFetch("/api/admin/areas"),

  create: (data) =>
    apiFetch("/api/admin/areas", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/areas/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/areas/${id}/toggle`, { method: "PATCH" }),

  remove: (id) =>
    apiFetch(`/api/admin/areas/${id}`, { method: "DELETE" }),
};
