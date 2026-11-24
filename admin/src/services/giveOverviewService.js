import { apiFetch } from "@/lib/api";

/** Give Admin (track 02) — TASK 4. Read-only. */
export const giveOverviewService = {
  get: () => apiFetch("/api/admin/give/overview"),
};
