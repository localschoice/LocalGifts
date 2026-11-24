import { apiFetch } from "../lib/api";

export const likesService = {
  list: (type) => {
    const q = type ? `?type=${type}` : "";
    return apiFetch(`/api/likes${q}`);
  },

  listIds: () => apiFetch("/api/likes/ids"),

  create: (entityType, entityId) =>
    apiFetch("/api/likes", {
      method: "POST",
      body: JSON.stringify({ entity_type: entityType, entity_id: entityId }),
    }),

  remove: (entityType, entityId) =>
    apiFetch(`/api/likes/${entityType}/${entityId}`, { method: "DELETE" }),
};
