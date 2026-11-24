import { apiFetch } from "../lib/api";

// Localgifts public customer-facing site — BACKEND routes /api/lg/*.
// Every route here is public: no login anywhere in Localgifts. Access
// control is either an unguessable token (secure_token, review_token) or the
// venue's own scan_token, both resolved server-side. See API_DOCS.md §38.
export const giftService = {
  listGifts: (params = {}) => {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    );
    const q = new URLSearchParams(clean).toString();
    return apiFetch(`/api/lg/gifts${q ? `?${q}` : ""}`);
  },

  getGift: (id) => apiFetch(`/api/lg/gifts/${id}`),

  getLocation: (id) => apiFetch(`/api/lg/locations/${id}`),

  checkout: (body) =>
    apiFetch(`/api/lg/checkout`, { method: "POST", body: JSON.stringify(body) }),

  getCheckoutStatus: (paymentId) => apiFetch(`/api/lg/checkout/${paymentId}/status`),

  getReveal: (secureToken) => apiFetch(`/api/lg/reveal/${secureToken}`),

  getScanGift: (scanToken, giftIdPublic) =>
    apiFetch(`/api/lg/scan/location/${scanToken}/gift/${giftIdPublic}`),

  redeem: (body) =>
    apiFetch(`/api/lg/scan/redeem`, { method: "POST", body: JSON.stringify(body) }),

  getScanRecent: (scanToken, params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/lg/scan/location/${scanToken}/recent${q ? `?${q}` : ""}`);
  },

  getReview: (reviewToken) => apiFetch(`/api/lg/reviews/${reviewToken}`),

  submitReview: (reviewToken, body) =>
    apiFetch(`/api/lg/reviews/${reviewToken}`, { method: "POST", body: JSON.stringify(body) }),
};
