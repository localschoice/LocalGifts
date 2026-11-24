import { apiFetch } from "@/lib/api";

/** Wrapped Story Admin (#52 Master V2) — BACKEND controllers/admin.wrapped.controller.js */
const BASE = "/api/admin/wrapped";

function qs(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const wrappedStoryService = {
  vibes: () => apiFetch(`${BASE}/vibes`),
  list: (params) => apiFetch(`${BASE}/stories${qs(params)}`),
  get: (id) => apiFetch(`${BASE}/stories/${id}`),
  create: (data) => apiFetch(`${BASE}/stories`, { method: "POST", body: JSON.stringify(data) }),
  update: (id, data) => apiFetch(`${BASE}/stories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  saveContent: (id, locale, data) =>
    apiFetch(`${BASE}/stories/${id}/content/${locale}`, { method: "PUT", body: JSON.stringify(data) }),
  transition: (id, locale, action) =>
    apiFetch(`${BASE}/stories/${id}/content/${locale}/${action}`, { method: "POST" }),
  importRows: (rows, apply) =>
    apiFetch(`${BASE}/stories/import`, { method: "POST", body: JSON.stringify({ rows, apply }) }),
};
