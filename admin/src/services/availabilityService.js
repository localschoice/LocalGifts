import { apiFetch } from "@/lib/api";

/** Review #10 - Admin availability controls (live / stopped for sale / not redeemable). */
export const availabilityService = {
  get: (target, id) => apiFetch(`/api/admin/availability/${target}/${id}`),

  set: (target, id, body) =>
    apiFetch(`/api/admin/availability/${target}/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  closeBusiness: (id, body) =>
    apiFetch(`/api/admin/availability/location/${id}/close`, { method: "POST", body: JSON.stringify(body) }),
};
