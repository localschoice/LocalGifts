import { apiFetch } from "@/lib/api";

export const passService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/passes${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/passes/${id}`),

  resendEmail: (id, email) =>
    apiFetch(`/api/admin/passes/${id}/resend-email`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
};
