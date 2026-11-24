import { apiFetch } from "../lib/api";

// Per BACKEND/API_DOCS.md §36 — two separate resources (don't conflate):
// "active address" (one per customer, cross-device) vs. "saved addresses"
// (the My LC address book). Confirming/using an address never implicitly
// saves it; saving never implicitly makes it active.
export const addressService = {
  // Rarely needed directly — GET /api/customer/me already includes
  // `activeAddress`, so most callers should read it from useMe() instead of
  // firing this. Use this only for an explicit mid-session refresh.
  getActive: () => apiFetch("/api/customer/active-address"),

  // `address` must already be confirmed (confirmed: true, confirmedAt set) —
  // the endpoint 400s otherwise. Never call this for an address still being
  // previewed/edited pre-confirmation.
  setActive: (address) =>
    apiFetch("/api/customer/active-address", {
      method: "PUT",
      body: JSON.stringify(address),
    }),

  // Sign-out only — clears the cross-device active-address pointer. Saved
  // addresses are a separate resource and are untouched by this call.
  clearActive: () =>
    apiFetch("/api/customer/active-address", { method: "DELETE" }),

  list: () => apiFetch("/api/customer/addresses"),

  // `payload` = Address fields + { labelType, customLabel?, isDefault? }.
  // customLabel is required (non-blank) when labelType === "custom".
  create: (payload) =>
    apiFetch("/api/customer/addresses", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  update: (id, patch) =>
    apiFetch(`/api/customer/addresses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  remove: (id) =>
    apiFetch(`/api/customer/addresses/${id}`, { method: "DELETE" }),
};
