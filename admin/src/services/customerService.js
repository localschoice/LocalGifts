import { apiFetch } from "@/lib/api";

export const customerService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/customers${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/customers/${id}`),

  // Client doc "LG - Review" point 4 — Admin must be able to view AND
  // change a customer's primary language, not just view it.
  updateLocale: (id, locale) =>
    apiFetch(`/api/admin/customers/${id}/locale`, { method: "PATCH", body: JSON.stringify({ locale }) }),
};
