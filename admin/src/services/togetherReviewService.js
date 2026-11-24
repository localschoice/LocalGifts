import { apiFetch } from "@/lib/api";

/** Wrapped V2 - Together review (BACKEND routes/admin.js /wrapped/together-review). Only LocalGifts Admin verifies Together. */
export const togetherReviewService = {
  list: (filter = "not_sure") => apiFetch(`/api/admin/wrapped/together-review?filter=${encodeURIComponent(filter)}`),
  verify: (giftId) => apiFetch(`/api/admin/wrapped/together-review/${giftId}/verify`, { method: "POST" }),
  unverify: (giftId) => apiFetch(`/api/admin/wrapped/together-review/${giftId}/unverify`, { method: "POST" }),
};
