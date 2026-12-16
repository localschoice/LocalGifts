import { apiFetch } from "@/lib/api";

// Selected Partners (client brief 15 Dec 2026). Backend: routes/admin.js /partners/:id/offer*, /selected-partners/*.
export const selectedPartnersService = {
  offerOptions: () => apiFetch("/api/admin/selected-partners/offers"),
  partnerOffer: (partnerId) => apiFetch(`/api/admin/partners/${partnerId}/offer`),
  reissue: (partnerId, { freeMonths, reason }) =>
    apiFetch(`/api/admin/partners/${partnerId}/offer/reissue`, { method: "POST", body: JSON.stringify({ free_months: freeMonths, reason: reason || undefined }) }),
  resendEmail: (emailId) => apiFetch(`/api/admin/selected-partners/emails/${emailId}/resend`, { method: "POST" }),
  settings: () => apiFetch("/api/admin/selected-partners/settings"),
  saveSettings: (reminders) => apiFetch("/api/admin/selected-partners/settings", { method: "PUT", body: JSON.stringify({ reminders }) }),
  followUp: () => apiFetch("/api/admin/selected-partners/follow-up"),
  report: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
    return apiFetch(`/api/admin/selected-partners/report${q ? `?${q}` : ""}`);
  },
};
