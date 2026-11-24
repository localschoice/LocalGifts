import { apiFetch } from "../lib/api";

export const cartService = {
  listAll: (locale) =>
    apiFetch(`/api/cart?locale=${locale ?? "nl"}`),

  get: (slug, locale) =>
    apiFetch(`/api/locations/${slug}/cart?locale=${locale ?? "nl"}`),

  addItem: (slug, body, locale) =>
    apiFetch(`/api/locations/${slug}/cart/items?locale=${locale ?? "nl"}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateItem: (slug, itemId, body, locale) =>
    apiFetch(`/api/locations/${slug}/cart/items/${itemId}?locale=${locale ?? "nl"}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  removeItem: (slug, itemId, locale) =>
    apiFetch(`/api/locations/${slug}/cart/items/${itemId}?locale=${locale ?? "nl"}`, {
      method: "DELETE",
    }),

  clear: (slug, locale) =>
    apiFetch(`/api/locations/${slug}/cart?locale=${locale ?? "nl"}`, {
      method: "DELETE",
    }),

  setBenefit: (slug, dealId, locale) =>
    apiFetch(`/api/locations/${slug}/cart/benefit?locale=${locale ?? "nl"}`, {
      method: "PATCH",
      body: JSON.stringify({ deal_id: dealId }),
    }),

  setFulfilment: (slug, body, locale) =>
    apiFetch(`/api/locations/${slug}/cart/fulfilment?locale=${locale ?? "nl"}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  setContact: (slug, body, locale) =>
    apiFetch(`/api/locations/${slug}/cart/contact?locale=${locale ?? "nl"}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  checkout: (slug, body, locale) =>
    apiFetch(`/api/locations/${slug}/cart/checkout?locale=${locale ?? "nl"}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
