import { apiFetch } from "../lib/api";

export const activitiesService = {
  getActivities: (page = 1, limit = 20, category) => {
    const params = new URLSearchParams();
    params.set("page", page);
    params.set("limit", limit);
    if (category) params.set("category", category);
    return apiFetch(`/api/activities?${params}`);
  },
  getUnreadCount: () => apiFetch("/api/activities/unread-count"),
  markAsRead: (id) => apiFetch(`/api/activities/${id}/read`, { method: "POST" }),
  markAllAsRead: () => apiFetch("/api/activities/read-all", { method: "POST" }),
  trackClick: (id) => apiFetch(`/api/activities/${id}/click`, { method: "POST" }),
};
