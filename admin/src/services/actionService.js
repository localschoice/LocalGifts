import { apiFetch } from "@/lib/api";

/** Action Center - the unified admin work queue. */
export const actionService = {
  queue: () => apiFetch("/api/admin/actions"),
};
