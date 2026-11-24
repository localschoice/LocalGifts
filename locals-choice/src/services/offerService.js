import { apiFetch } from "../lib/api";

export const offerService = {
  list: (slug, params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/locations/${slug}/offers${q ? `?${q}` : ""}`);
  },
};
