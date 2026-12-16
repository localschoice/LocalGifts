import { apiFetch } from "@/lib/api";

export const partnerService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/partners${q ? `?${q}` : ""}`);
  },

  get: (id) => apiFetch(`/api/admin/partners/${id}`),

  create: (data) =>
    apiFetch("/api/admin/partners", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  toggle: (id) =>
    apiFetch(`/api/admin/partners/${id}/toggle`, { method: "PATCH" }),

  sendDashboardEmail: (id) =>
    apiFetch(`/api/admin/partners/${id}/send-dashboard-email`, { method: "POST" }),

  resendInvite: (id) =>
    apiFetch(`/api/admin/partners/${id}/resend-invite`, { method: "POST" }),

  // TASK 36 (Phase 8, part 2) — merchant self-registration onboarding review.
  updateVerification: (id, data) =>
    apiFetch(`/api/admin/partners/${id}/verification`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Selected Partners (15 Dec 2026): the offer Admin chose travels with the approval (0 = Standard).
  approveOnboarding: (id, translationsConfirmed = false, offer = null) =>
    apiFetch(`/api/admin/partners/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({
        translations_confirmed: translationsConfirmed,
        ...(offer ? { offer_free_months: offer.freeMonths, offer_reason: offer.reason || undefined } : {}),
      }),
    }),

  requestOnboardingChanges: (id, note) =>
    apiFetch(`/api/admin/partners/${id}/request-changes`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),

  rejectOnboarding: (id, note) =>
    apiFetch(`/api/admin/partners/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),

  // Direct project-owner request (2026-09-18) — let an admin put a
  // genuinely `rejected` application back into `in_review` after being
  // convinced off-platform (a call, an email).
  reopenOnboarding: (id) =>
    apiFetch(`/api/admin/partners/${id}/reopen`, {
      method: "POST",
    }),

  // Accept material changes an admin made after approval as a new approved
  // revision, so Confirm Go Live's "approved data still matches" guard passes.
  acceptCurrentData: (id) =>
    apiFetch(`/api/admin/partners/${id}/accept-current-data`, {
      method: "POST",
    }),

  // Onboarding State Machine Rework (Tracks 03+04, TASK 1 backend, TASK 5
  // frontend) — the manual Confirm Go Live gate. `correlationId` is
  // optional (threaded into the audit metadata only, see confirmGoLive's
  // own doc comment) — a fresh one per click lets the audit trail tell two
  // separate attempts apart if the first one failed a guard.
  // Mollie Connect (8 Dec 2026): the business's own Mollie connection, read-only for Admin, plus a re-read from Mollie.
  getMollie: (id) => apiFetch(`/api/admin/partners/${id}/mollie`),
  syncMollie: (id) => apiFetch(`/api/admin/partners/${id}/mollie/sync`, { method: "POST" }),

  confirmGoLive: (id, correlationId) =>
    apiFetch(`/api/admin/partners/${id}/confirm-go-live`, {
      method: "POST",
      body: JSON.stringify({ correlationId }),
    }),

  // Critical Blocker #3 ("Admin must have full manual control over ALL
  // Business data") — reuses the exact same cancelSubscription logic the
  // business's own cancel endpoint calls (real Mollie cancel + DB update),
  // just admin-initiated.
  cancelSubscription: (id) =>
    apiFetch(`/api/admin/partners/${id}/subscription/cancel`, { method: "POST" }),

  // Client doc "LG - Review" point 4 — Admin must be able to view AND
  // change a business's primary language, not just view it.
  updateLocale: (id, locale) =>
    apiFetch(`/api/admin/partners/${id}/locale`, { method: "PATCH", body: JSON.stringify({ locale }) }),
};
