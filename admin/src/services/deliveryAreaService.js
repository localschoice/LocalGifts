import { apiFetch } from "@/lib/api";

export const deliveryAreaService = {
  list: () => apiFetch("/api/admin/delivery-areas"),

  get: (id) => apiFetch(`/api/admin/delivery-areas/${id}`),

  create: (data) =>
    apiFetch("/api/admin/delivery-areas", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/delivery-areas/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) => apiFetch(`/api/admin/delivery-areas/${id}/toggle`, { method: "PATCH" }),

  remove: (id, { force = false } = {}) =>
    apiFetch(`/api/admin/delivery-areas/${id}${force ? "?force=true" : ""}`, { method: "DELETE" }),

  eligibleLocations: (id) => apiFetch(`/api/admin/delivery-areas/${id}/eligible-locations`),

  assignedLocations: (id) => apiFetch(`/api/admin/delivery-areas/${id}/locations`),

  assignLocations: (id, locationIds, defaults = {}) =>
    apiFetch(`/api/admin/delivery-areas/${id}/locations`, {
      method: "POST",
      body: JSON.stringify({ location_ids: locationIds, ...defaults }),
    }),

  updateAssignment: (id, locationId, data) =>
    apiFetch(`/api/admin/delivery-areas/${id}/locations/${locationId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  removeAssignment: (id, locationId) =>
    apiFetch(`/api/admin/delivery-areas/${id}/locations/${locationId}`, { method: "DELETE" }),

  bulkRemoveAssignments: (id, locationIds) =>
    apiFetch(`/api/admin/delivery-areas/${id}/locations/bulk-remove`, {
      method: "POST",
      body: JSON.stringify({ location_ids: locationIds }),
    }),

  locationDeliveryAreas: (locationId) => apiFetch(`/api/admin/locations/${locationId}/delivery-areas`),

  reorderLocationPriority: (locationId, orderedAreaIds) =>
    apiFetch(`/api/admin/locations/${locationId}/delivery-areas/priority`, {
      method: "PATCH",
      body: JSON.stringify({ ordered_area_ids: orderedAreaIds }),
    }),
};
