import { apiFetch } from "@/lib/api";

export const scanLogService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/scan-logs${q ? `?${q}` : ""}`);
  },
};
