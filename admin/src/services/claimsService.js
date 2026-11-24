import { apiFetch } from "@/lib/api";

export const claimsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/claims${q ? `?${q}` : ""}`);
  },
};
