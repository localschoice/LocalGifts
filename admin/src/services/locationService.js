import { apiFetch } from "@/lib/api";

export const locationService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/locations${q ? `?${q}` : ""}`);
  },

  create: (data) =>
    apiFetch("/api/admin/locations", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/locations/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/locations/${id}/toggle`, { method: "PATCH" }),

  uploadImage: (id, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/admin/locations/${id}/images`, {
      method: "POST",
      body: form,
    });
  },

  deleteImage: (id, url) =>
    apiFetch(`/api/admin/locations/${id}/images`, {
      method: "DELETE",
      body: JSON.stringify({ url }),
    }),

  // Deals
  listDeals: (locationId) =>
    apiFetch(`/api/admin/locations/${locationId}/deals`),

  createDeal: (locationId, data) =>
    apiFetch(`/api/admin/locations/${locationId}/deals`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateDeal: (locationId, dealId, data) =>
    apiFetch(`/api/admin/locations/${locationId}/deals/${dealId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggleDeal: (locationId, dealId) =>
    apiFetch(`/api/admin/locations/${locationId}/deals/${dealId}/toggle`, {
      method: "PATCH",
    }),

  uploadDealImage: (locationId, dealId, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/admin/locations/${locationId}/deals/${dealId}/image`, {
      method: "POST",
      body: form,
    });
  },

  deleteDealImage: (locationId, dealId) =>
    apiFetch(`/api/admin/locations/${locationId}/deals/${dealId}/image`, {
      method: "DELETE",
    }),

  // Menu
  uploadMenuImage: (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch(`/api/admin/locations/${id}/menu/images`, {
      method: "POST",
      body: form,
    });
  },

  deleteMenuImage: (id, url) =>
    apiFetch(`/api/admin/locations/${id}/menu/images`, {
      method: "DELETE",
      body: JSON.stringify({ url }),
    }),

  uploadMenuPdf: (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch(`/api/admin/locations/${id}/menu/pdf`, {
      method: "POST",
      body: form,
    });
  },

  deleteMenuPdf: (id) =>
    apiFetch(`/api/admin/locations/${id}/menu/pdf`, { method: "DELETE" }),

  setMenuLink: (id, url) =>
    apiFetch(`/api/admin/locations/${id}/menu/link`, {
      method: "PUT",
      body: JSON.stringify({ url }),
    }),

  deleteMenuLink: (id) =>
    apiFetch(`/api/admin/locations/${id}/menu/link`, { method: "DELETE" }),
};
