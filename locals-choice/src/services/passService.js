import { apiFetch } from "../lib/api";

export const passService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/passes${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/passes/${id}`),

  purchase: (data) =>
    apiFetch("/api/passes/purchase", { method: "POST", body: JSON.stringify(data) }),

  myPasses: () => apiFetch("/api/passes/my"),

  getByToken: (token) => apiFetch(`/api/pass/${token}`),

  getTypes: () => apiFetch("/api/pass/types"),

  validate: (passId) => apiFetch(`/api/validate/${passId}`),
};
