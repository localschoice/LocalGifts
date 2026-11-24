import { apiFetch } from "@/lib/api";

// Review-doc item 6 ("LG Card") — BACKEND routes/admin.js /api/admin/lg-cards/*
export const lgCardService = {
  listDenominations: () => apiFetch(`/api/admin/lg-cards/denominations`),

  updateDenomination: (valueCents, patch) =>
    apiFetch(`/api/admin/lg-cards/denominations/${valueCents}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  // Real, confirmed bug (direct user report — admin Cards tab showing "No
  // cards found" for a real, existing card): `new URLSearchParams({search:
  // undefined})` does NOT omit the key — it stringifies the value via
  // String(undefined), producing the literal query string
  // "search=undefined", which the backend then used as a real ILIKE filter
  // (matching zero real rows, since none of them actually contain the
  // substring "undefined"). Strip undefined/empty values before building
  // the query string instead of passing the params object straight through.
  listCards: (params = {}) => {
    const cleaned = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));
    const q = new URLSearchParams(cleaned).toString();
    return apiFetch(`/api/admin/lg-cards${q ? `?${q}` : ""}`);
  },

  getCard: (id) => apiFetch(`/api/admin/lg-cards/${id}`),
};
