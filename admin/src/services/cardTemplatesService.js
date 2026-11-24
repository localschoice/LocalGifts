import { apiFetch } from "@/lib/api";

/** LocalGifts 1.0 section 6/14 — Gift Card templates (BACKEND routes/admin.js /card-templates). */
export const cardTemplatesService = {
  list: () => apiFetch("/api/admin/card-templates"),

  update: (id, data) =>
    apiFetch(`/api/admin/card-templates/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  setMoments: (id, momentKeys) =>
    apiFetch(`/api/admin/card-templates/${id}/moments`, { method: "PUT", body: JSON.stringify({ moment_keys: momentKeys }) }),

  upsertOccasion: (id, data) =>
    apiFetch(`/api/admin/card-templates/${id}/occasions`, { method: "POST", body: JSON.stringify(data) }),

  setMomentCards: (id, cardCodes) =>
    apiFetch(`/api/admin/card-moments/${id}/cards`, { method: "PUT", body: JSON.stringify({ card_codes: cardCodes }) }),

  removeOccasion: (id, occasionKey) =>
    apiFetch(`/api/admin/card-templates/${id}/occasions?occasion_key=${encodeURIComponent(occasionKey)}`, { method: "DELETE" }),
};
