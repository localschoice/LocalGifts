import { apiFetch } from "@/lib/api";

export const featuredLocationService = {
  get: () => apiFetch("/api/admin/featured-location"),

  set: (locationId) =>
    apiFetch("/api/admin/featured-location", {
      method: "PUT",
      body: JSON.stringify({ location_id: locationId }),
    }),

  clear: () =>
    apiFetch("/api/admin/featured-location", { method: "DELETE" }),
};
