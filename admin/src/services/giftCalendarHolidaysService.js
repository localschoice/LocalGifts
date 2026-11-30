import { apiFetch } from "@/lib/api";

/**
 * Review-doc item 7 ("Gift Calendar") — direct user request: "a place in
 * admin they can add or remove dates like the Holidays." Mirrors
 * giveTaxonomyService.js's own REST shape (same backend convention).
 */
export const giftCalendarHolidaysService = {
  list: () => apiFetch("/api/admin/calendar-holidays"),

  // LG.pdf point 4 (30 Nov 2026): yearly-entered occasions without a date for this year (and, from 1 September, next year).
  dateGaps: () => apiFetch("/api/admin/calendar-holidays/date-gaps"),

  create: (data) =>
    apiFetch("/api/admin/calendar-holidays", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id, data) =>
    apiFetch(`/api/admin/calendar-holidays/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // "Remove" per the direct user request — a soft remove (active=false)
  // server-side, not a hard delete (see migration 164's own comment).
  remove: (id) =>
    apiFetch(`/api/admin/calendar-holidays/${id}`, { method: "DELETE" }),
};
