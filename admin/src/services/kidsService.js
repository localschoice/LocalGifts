import { apiFetch } from "@/lib/api";

// LocalGifts for Kids, phase 0. Backend: routes/admin.js /kids/* (services/kids.service.js).
export const kidsService = {
  settings: () => apiFetch("/api/admin/kids/settings"),
  saveSettings: (body) => apiFetch("/api/admin/kids/settings", { method: "PUT", body: JSON.stringify(body) }),
  setRegionMode: (areaId, kidsMode) => apiFetch(`/api/admin/kids/regions/${areaId}`, { method: "PATCH", body: JSON.stringify({ kids_mode: kidsMode }) }),
  reviews: (status) => apiFetch(`/api/admin/kids/reviews?status=${encodeURIComponent(status)}`),
  saveReview: (giftId, body) => apiFetch(`/api/admin/kids/reviews/${giftId}`, { method: "PUT", body: JSON.stringify(body) }),
};
