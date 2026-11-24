import { apiFetch } from "@/lib/api";

export const cmsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/cms${q ? `?${q}` : ""}`);
  },

  get: (key, locale) =>
    apiFetch(`/api/cms/${encodeURIComponent(key)}?locale=${locale}`),

  update: (key, locale, value) =>
    apiFetch(`/api/admin/cms/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ locale, value }),
    }),

  bulkUpdate: (updates) =>
    apiFetch("/api/admin/cms/bulk", {
      method: "PUT",
      body: JSON.stringify({ updates }),
    }),
};
