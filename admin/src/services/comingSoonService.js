import { apiFetch, tokenStore } from "@/lib/api";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** Review #30 - LocalGifts Coming Soon: Early Access sign-ups and "Recommend a Local Favorite" tips (LG admin only). */
export const comingSoonService = {
  listEarlyAccess: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/lg/early-access${q ? `?${q}` : ""}`);
  },
  // CSV needs the raw response (apiFetch parses JSON), so this one fetches directly with the same admin token.
  exportEarlyAccess: async () => {
    const token = tokenStore.get();
    const res = await fetch(`${BASE_URL}/api/admin/lg/early-access/export`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.blob();
  },
  listTips: () => apiFetch("/api/admin/lg/local-tips"),
  setTipStatus: (id, status) => apiFetch(`/api/admin/lg/local-tips/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
};
