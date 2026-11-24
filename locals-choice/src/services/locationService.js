import { apiFetch } from "../lib/api";

export const locationService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/locations${q ? `?${q}` : ""}`);
  },

  getBySlug: (slug, locale) => {
    const q = locale ? `?locale=${locale}` : '';
    return apiFetch(`/api/locations/${slug}${q}`);
  },

  create: (data) =>
    apiFetch("/api/locations", { method: "POST", body: JSON.stringify(data) }),

  update: (id, data) =>
    apiFetch(`/api/locations/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  toggle: (id) =>
    apiFetch(`/api/locations/${id}/toggle`, { method: "PATCH" }),

  uploadImage: (id, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/locations/${id}/images`, {
      method: "POST",
      headers: {},
      body: form,
    });
  },
};
