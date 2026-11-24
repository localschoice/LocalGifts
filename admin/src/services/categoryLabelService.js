import { apiFetch } from "@/lib/api";

export const categoryLabelService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/category-labels${q ? `?${q}` : ""}`);
  },

  create: (data) =>
    apiFetch("/api/admin/category-labels", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/category-labels/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/category-labels/${id}/toggle`, { method: "PATCH" }),

  reorder: (ids) =>
    apiFetch("/api/admin/category-labels/reorder", {
      method: "PATCH",
      body: JSON.stringify({ ids }),
    }),

  remove: (id) =>
    apiFetch(`/api/admin/category-labels/${id}`, { method: "DELETE" }),

  uploadImage: (file) => {
    const formData = new FormData();
    formData.append("image", file);
    return apiFetch("/api/admin/categories/upload-image", {
      method: "POST",
      body: formData,
    });
  },
};
