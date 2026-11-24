import { apiFetch } from "@/lib/api";

export const assistedOnboardingService = {
  getOptions: () => apiFetch("/api/admin/onboarding/assisted/options"),

  listDrafts: () => apiFetch("/api/admin/onboarding/assisted/drafts"),

  getDraft: (partnerId) => apiFetch(`/api/admin/onboarding/assisted/drafts/${partnerId}`),

  saveDraft: (data) =>
    apiFetch("/api/admin/onboarding/assisted/save-draft", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  submitAndApprove: (partnerId, data) =>
    apiFetch(`/api/admin/onboarding/assisted/${partnerId}/submit-and-approve`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  generatePaymentLink: (partnerId, data) =>
    apiFetch(`/api/admin/onboarding/assisted/${partnerId}/payment-link`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  verifyPayment: (partnerId) =>
    apiFetch(`/api/admin/onboarding/assisted/${partnerId}/verify-payment`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  handover: (partnerId, data) =>
    apiFetch(`/api/admin/onboarding/assisted/${partnerId}/handover`, {
      method: "POST",
      body: JSON.stringify(data ?? {}),
    }),

  confirmGoLive: (partnerId, correlationId) =>
    apiFetch(`/api/admin/partners/${partnerId}/confirm-go-live`, {
      method: "POST",
      body: JSON.stringify({ correlationId }),
    }),
};
