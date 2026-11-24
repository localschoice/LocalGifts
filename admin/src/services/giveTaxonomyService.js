import { apiFetch } from "@/lib/api";

/**
 * Give Admin (track 02) — TASK 1. Mirrors `mainCategoryService.js`'s own
 * shape exactly (same REST convention the backend route mirrors too).
 */
export const giveTaxonomyService = {
  list: () => apiFetch("/api/admin/give/taxonomy"),

  create: (data) =>
    apiFetch("/api/admin/give/taxonomy", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // `data` must include `expected_updated_at` (optimistic concurrency,
  // Part 2) — the item's own `updated_at` as last loaded by the caller.
  update: (id, data) =>
    apiFetch(`/api/admin/give/taxonomy/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/give/taxonomy/${id}/toggle`, { method: "PATCH" }),

  reorder: (group, ids) =>
    apiFetch("/api/admin/give/taxonomy/reorder", {
      method: "PATCH",
      body: JSON.stringify({ group, ids }),
    }),

  remove: (id) =>
    apiFetch(`/api/admin/give/taxonomy/${id}`, { method: "DELETE" }),

  // Review #12 — move every Gift of one wish onto another wish.
  reassignWish: (id, toId) =>
    apiFetch(`/api/admin/give/taxonomy/${id}/reassign`, {
      method: "POST",
      body: JSON.stringify({ to_id: toId }),
    }),
};
