import { apiFetch } from "@/lib/api";

// Read-only pool of active deals ("Benefits") an admin can pick from — deals
// themselves are managed under Locations > Deals, not here.
export const benefitsService = {
  list: () => apiFetch("/api/admin/benefits"),
};
