import { apiFetch } from "@/lib/api";

/** Give Admin (track 02) — TASK 2: Business Detail. */
export const giveBusinessService = {
  // Direct user request — the Businesses directory list. `URLSearchParams`
  // stringifies `undefined` as the literal string "undefined" (a real JS
  // quirk), so an omitted `search` param was silently becoming
  // `?search=undefined` and matching nothing — strip nullish values first.
  list: (params = {}) => {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    );
    const q = new URLSearchParams(clean).toString();
    return apiFetch(`/api/admin/give/businesses${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/give/business/${id}`),

  // address_label: the address text the admin picked; the server saves the address, postcode and city from the point (14 Dec 2026).
  updateCoordinates: (id, { lat, lng, address_label }) =>
    apiFetch(`/api/admin/give/business/${id}/coordinates`, {
      method: "PATCH",
      body: JSON.stringify({ lat, lng, address_label: address_label ?? null }),
    }),

  // Store Page "Hier kom je voor": up to 3 canonical offering ids, in display order (ONE MASTER 13 Nov 2026).
  updateFindHere: (id, optionIds) =>
    apiFetch(`/api/admin/give/business/${id}/find-here`, {
      method: "PATCH",
      body: JSON.stringify({ option_ids: optionIds }),
    }),

  updateNotes: (id, notes) =>
    apiFetch(`/api/admin/give/business/${id}/notes`, {
      method: "PATCH",
      body: JSON.stringify({ notes }),
    }),

  // The candidate-search half of re-geocoding reuses the EXISTING public
  // geocode endpoint (routes/geocode.js), not a new admin-scoped one — see
  // admin.give-business.controller.js's own header comment for why.
  // Google autocomplete results carry a place_id but no coordinates: placeDetails resolves one (same session token = one Google session).
  searchAddress: (q, session) => apiFetch(`/api/geocode/search?q=${encodeURIComponent(q)}${session ? `&session=${encodeURIComponent(session)}` : ""}`),
  placeDetails: (placeId, session) => apiFetch(`/api/geocode/place/${encodeURIComponent(placeId)}${session ? `?session=${encodeURIComponent(session)}` : ""}`),

  // Store Page Google rating: link (placeId) or unlink (null) the business's Google listing.
  updateGooglePlace: (id, placeId) =>
    apiFetch(`/api/admin/give/business/${id}/google-place`, {
      method: "PATCH",
      body: JSON.stringify({ place_id: placeId }),
    }),
};
