import { apiFetch } from "@/lib/api";

export const mainCategoryService = {
  list: () => apiFetch("/api/admin/main-categories"),

  create: (data) =>
    apiFetch("/api/admin/main-categories", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/main-categories/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/main-categories/${id}/toggle`, { method: "PATCH" }),

  reorder: (ids) =>
    apiFetch("/api/admin/main-categories/reorder", {
      method: "PATCH",
      body: JSON.stringify({ ids }),
    }),

  remove: (id) =>
    apiFetch(`/api/admin/main-categories/${id}`, { method: "DELETE" }),

  uploadImage: (file) => {
    const formData = new FormData();
    formData.append("image", file);
    return apiFetch("/api/admin/categories/upload-image", {
      method: "POST",
      body: formData,
    });
  },
};
