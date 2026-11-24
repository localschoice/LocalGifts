import { apiFetch } from "@/lib/api";

/**
 * LocalGifts 1.0 LG Admin "Audit logs": the whole audit trail (every business + platform-wide Give Admin actions), read-only.
 * BACKEND: GET /api/admin/audit-log and /api/admin/audit-log/options.
 */
export const auditLogService = {
  list: (params = {}) => {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v != null));
    const q = new URLSearchParams(clean).toString();
    return apiFetch(`/api/admin/audit-log${q ? `?${q}` : ""}`);
  },
  options: () => apiFetch("/api/admin/audit-log/options"),
};
