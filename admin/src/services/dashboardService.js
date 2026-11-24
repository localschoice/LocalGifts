import { apiFetch } from "@/lib/api";

export const dashboardService = {
  stats: () => apiFetch("/api/admin/dashboard"),
};
