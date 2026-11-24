import { apiFetch } from "../lib/api";

export const membershipService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/memberships${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/memberships/${id}`),

  subscribe: (data) =>
    apiFetch("/api/memberships/subscribe", { method: "POST", body: JSON.stringify(data) }),
};
