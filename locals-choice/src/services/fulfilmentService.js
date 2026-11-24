import { apiFetch } from "../lib/api";

export const fulfilmentService = {
  getOptions: (slug, { method, lat, lng, date } = {}) => {
    const params = new URLSearchParams();
    if (method) params.set("method", method);
    if (lat != null) params.set("lat", lat);
    if (lng != null) params.set("lng", lng);
    if (date) params.set("date", date);
    const q = params.toString();
    return apiFetch(`/api/locations/${slug}/fulfilment-options${q ? `?${q}` : ""}`);
  },
};
