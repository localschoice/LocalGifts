import { apiFetch } from "@/lib/api";

export const businessService = {
  locations: () => apiFetch("/api/business/locations"),

  // Team & Access — the caller's own role/permissions, drives nav filtering
  // and the /business layout redirect guard (see lib/businessAccess.js).
  session: () => apiFetch("/api/business/me"),

  // Public, unauthenticated — partners use this instead of
  // /api/admin/main-categories, which is gated behind admin auth.
  mainCategories: () => apiFetch("/api/categories"),

  // Public, unauthenticated — areas with their nested cities, for the
  // Profile page's Address section (mirrors admin's Area→City cascade).
  areas: () => apiFetch("/api/areas"),

  // Offer categories
  listOfferCategories: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/offer-categories`),

  createOfferCategory: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/offer-categories`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateOfferCategory: (locationId, categoryId, data) =>
    apiFetch(`/api/business/locations/${locationId}/offer-categories/${categoryId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteOfferCategory: (locationId, categoryId) =>
    apiFetch(`/api/business/locations/${locationId}/offer-categories/${categoryId}`, {
      method: "DELETE",
    }),

  // Offers
  listOffers: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/offers`),

  getOffer: (locationId, offerId) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}`),

  createOffer: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/offers`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateOffer: (locationId, offerId, data) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  toggleOfferActive: (locationId, offerId) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}/active`, {
      method: "PATCH",
    }),

  toggleOfferAvailability: (locationId, offerId) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}/availability`, {
      method: "PATCH",
    }),

  deleteOffer: (locationId, offerId) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}`, {
      method: "DELETE",
    }),

  uploadOfferImage: (locationId, offerId, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/business/locations/${locationId}/offers/${offerId}/image`, {
      method: "POST",
      body: form,
    });
  },

  deleteOfferImage: (locationId, offerId) =>
    apiFetch(`/api/business/locations/${locationId}/offers/${offerId}/image`, {
      method: "DELETE",
    }),

  // Availability & Fulfilment
  getFulfilment: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/fulfilment`),

  updateFulfilment: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/fulfilment`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Zones are read-only here — definitions (radius/postcodes, fee, ETA,
  // which locations) are managed by Admin under Delivery Areas. Minimum
  // order is the one field a partner can still tune per assigned zone.
  updateZoneMinimumOrder: (locationId, zoneId, minimumOrderAmount) =>
    apiFetch(`/api/business/locations/${locationId}/fulfilment/zones/${zoneId}/minimum-order`, {
      method: "PATCH",
      body: JSON.stringify({ minimum_order_amount: minimumOrderAmount }),
    }),

  // Busy mode — a temporary self-service prep-time bump, toggled from Overview.
  setBusyMode: (locationId, enabled) =>
    apiFetch(`/api/business/locations/${locationId}/fulfilment/busy-mode`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),

  // Free delivery — threshold above which delivery is free, per assigned zone.
  updateZoneFreeDelivery: (locationId, zoneId, { enabled, threshold }) =>
    apiFetch(`/api/business/locations/${locationId}/fulfilment/zones/${zoneId}/free-delivery`, {
      method: "PATCH",
      body: JSON.stringify({ enabled, threshold }),
    }),

  // Orders
  listOrders: (locationId, status) => {
    const q = status ? `?status=${encodeURIComponent(status)}` : "";
    return apiFetch(`/api/business/locations/${locationId}/orders${q}`);
  },

  getOrder: (orderId) => apiFetch(`/api/business/orders/${orderId}`),

  // table_number is dine-in only, optional — sent along with any status
  // change (typically "accepted") when the location has table numbers
  // enabled, see business/orders/page.jsx.
  updateOrderStatus: (orderId, status, table_number) =>
    apiFetch(`/api/business/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify(table_number ? { status, table_number } : { status }),
    }),

  // Finance & Payouts
  getFinance: (locationId, params) => {
    const query = params ? new URLSearchParams(params).toString() : "";
    return apiFetch(`/api/business/locations/${locationId}/finance${query ? `?${query}` : ""}`);
  },

  // Settings
  getSettings: (locationId) => apiFetch(`/api/business/locations/${locationId}/settings`),

  updateSettings: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/settings`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deactivateLocation: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/deactivate`, { method: "POST" }),

  reactivateLocation: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/reactivate`, { method: "POST" }),

  requestLocationDeletion: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/deletion-request`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Benefits
  listBenefits: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/deals`),

  getBenefit: (locationId, dealId) =>
    apiFetch(`/api/business/locations/${locationId}/deals/${dealId}`),

  createBenefit: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/deals`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateBenefit: (locationId, dealId, data) =>
    apiFetch(`/api/business/locations/${locationId}/deals/${dealId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  setBenefitStatus: (locationId, dealId, status) =>
    apiFetch(`/api/business/locations/${locationId}/deals/${dealId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  uploadBenefitImage: (locationId, dealId, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/business/locations/${locationId}/deals/${dealId}/image`, {
      method: "POST",
      body: form,
    });
  },

  deleteBenefitImage: (locationId, dealId) =>
    apiFetch(`/api/business/locations/${locationId}/deals/${dealId}/image`, {
      method: "DELETE",
    }),

  // Localgifts — BACKEND routes/business.js /locations/:locationId/lg/*
  listLgGifts: (locationId) => apiFetch(`/api/business/locations/${locationId}/lg/gifts`),

  getLgGift: (locationId, giftId) => apiFetch(`/api/business/locations/${locationId}/lg/gifts/${giftId}`),

  createLgGift: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/lg/gifts`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateLgGift: (locationId, giftId, data) =>
    apiFetch(`/api/business/locations/${locationId}/lg/gifts/${giftId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  publishLgGift: (locationId, giftId) =>
    apiFetch(`/api/business/locations/${locationId}/lg/gifts/${giftId}/publish`, { method: "POST" }),

  pauseLgGift: (locationId, giftId) =>
    apiFetch(`/api/business/locations/${locationId}/lg/gifts/${giftId}/pause`, { method: "POST" }),

  duplicateLgGift: (locationId, giftId) =>
    apiFetch(`/api/business/locations/${locationId}/lg/gifts/${giftId}/duplicate`, { method: "POST" }),

  getLgDashboard: (locationId) => apiFetch(`/api/business/locations/${locationId}/lg/dashboard`),

  // Localgifts — Business OS Scan & Redeem (authenticated second path onto
  // the same Check → Redeem → Done flow as the public /gifts/redeem/:scan_token
  // page, which keeps working unchanged).
  checkLgScanGift: (locationId, giftIdPublic) =>
    apiFetch(`/api/business/locations/${locationId}/lg/scan/check-gift/${giftIdPublic}`),

  redeemLgScanGift: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/lg/scan/redeem`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getLgScanRecent: (locationId, params) => {
    const query = params ? new URLSearchParams(params).toString() : "";
    return apiFetch(`/api/business/locations/${locationId}/lg/scan/recent${query ? `?${query}` : ""}`);
  },

  // Profile
  getProfile: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/profile`),

  updateProfile: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/profile`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  uploadProfileImage: (locationId, file) => {
    const form = new FormData();
    form.append("image", file);
    return apiFetch(`/api/business/locations/${locationId}/profile/image`, {
      method: "POST",
      body: form,
    });
  },

  deleteProfileImage: (locationId, url) =>
    apiFetch(`/api/business/locations/${locationId}/profile/image`, {
      method: "DELETE",
      body: JSON.stringify({ url }),
    }),

  setCoverImage: (locationId, url) =>
    apiFetch(`/api/business/locations/${locationId}/profile/image/cover`, {
      method: "PATCH",
      body: JSON.stringify({ url }),
    }),

  listSpecialDates: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/special-dates`),

  createSpecialDate: (locationId, data) =>
    apiFetch(`/api/business/locations/${locationId}/special-dates`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateSpecialDate: (locationId, dateId, data) =>
    apiFetch(`/api/business/locations/${locationId}/special-dates/${dateId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteSpecialDate: (locationId, dateId) =>
    apiFetch(`/api/business/locations/${locationId}/special-dates/${dateId}`, {
      method: "DELETE",
    }),

  // Claims — physical QR benefit verification
  listClaims: (locationId) =>
    apiFetch(`/api/business/locations/${locationId}/claims`),

  acceptClaim: (claimId, tableNumber) =>
    apiFetch(`/api/business/claims/${claimId}/accept`, {
      method: "PATCH",
      body: JSON.stringify({ table_number: tableNumber }),
    }),

  rejectClaim: (claimId, tableNumber) =>
    apiFetch(`/api/business/claims/${claimId}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ table_number: tableNumber }),
    }),

  // Team & Access
  listTeam: () => apiFetch("/api/business/team"),

  inviteTeamMember: (data) =>
    apiFetch("/api/business/team/invite", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  resendTeamInvite: (memberId) =>
    apiFetch(`/api/business/team/${memberId}/resend-invite`, {
      method: "POST",
    }),

  updateTeamMember: (memberId, data) =>
    apiFetch(`/api/business/team/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  removeTeamMember: (memberId) =>
    apiFetch(`/api/business/team/${memberId}`, {
      method: "DELETE",
    }),

  // Payout details (bank account + contract) & manual payout summary/history
  getPayoutDetails: () => apiFetch("/api/business/payout-details"),

  updatePayoutDetails: (data) =>
    apiFetch("/api/business/payout-details", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  getPayoutSummary: () => apiFetch("/api/business/payouts/summary"),

  listPayoutBatches: () => apiFetch("/api/business/payouts/batches"),
};
