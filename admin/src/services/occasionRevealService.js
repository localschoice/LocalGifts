import { apiFetch } from "@/lib/api";

/** Gift Reveal V10 — page-1 copy per occasion. `data` must include `expected_updated_at` once the occasion has reveal copy. */
export const occasionRevealService = {
  list: () => apiFetch("/api/admin/give/occasion-reveal"),

  save: (itemId, data) =>
    apiFetch(`/api/admin/give/occasion-reveal/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
};
