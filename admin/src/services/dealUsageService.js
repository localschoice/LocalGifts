import { apiFetch } from "@/lib/api";

export const dealUsageService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/deal-usages${q ? `?${q}` : ""}`);
  },
};
