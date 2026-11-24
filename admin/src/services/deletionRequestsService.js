import { apiFetch } from "@/lib/api";

export const deletionRequestsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/deletion-requests${q ? `?${q}` : ""}`);
  },

  approve: (id, kind = "account") =>
    apiFetch(`/api/admin/deletion-requests/${id}/approve?kind=${kind}`, { method: "POST" }),

  reject: (id, reason, kind = "account") =>
    apiFetch(`/api/admin/deletion-requests/${id}/reject?kind=${kind}`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
};
