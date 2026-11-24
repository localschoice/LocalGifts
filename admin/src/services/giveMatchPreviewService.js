import { apiFetch } from "@/lib/api";

/** Give Admin (track 02) — TASK 5. Read-only. */
export const giveMatchPreviewService = {
  run: (params) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null));
    return apiFetch(`/api/admin/give/match-preview?${qs.toString()}`);
  },
  // Same public, no-auth taxonomy read the customer app itself uses (track
  // 01) — active-only, matching what a real customer query could ever
  // actually select (an admin previewing shouldn't be offered an inactive
  // option no customer could ever pick either).
  taxonomy: () => apiFetch("/api/lg/give/taxonomy"),
  // Same public places search the customer app's 2A screen uses — reused
  // here for the "search a business" input on the place route.
  places: (search) => apiFetch(`/api/lg/give/places?search=${encodeURIComponent(search)}`),
};
