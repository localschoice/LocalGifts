import { apiFetch } from "@/lib/api";

// Admin extension for Localgifts — BACKEND routes/admin.js /api/admin/lg/*
export const lgService = {
  listGiftTemplates: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/lg/gifts${q ? `?${q}` : ""}`);
  },

  listInstances: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/lg/instances${q ? `?${q}` : ""}`);
  },

  getInstance: (id) => apiFetch(`/api/admin/lg/instances/${id}`),

  // recipientEmail optional — omit/leave unchanged for a plain resend to the
  // existing address, pass a new one to correct a typo'd address first.
  resendDelivery: (id, recipientEmail) =>
    apiFetch(`/api/admin/lg/instances/${id}/resend-delivery`, {
      method: "POST",
      body: JSON.stringify(recipientEmail ? { recipient_email: recipientEmail } : {}),
    }),

  notifySender: (id) =>
    apiFetch(`/api/admin/lg/instances/${id}/notify-sender`, { method: "POST" }),

  // amountCents optional — omit for a full refund, pass a positive integer
  // for a partial monetary refund (pre-launch QA point 28).
  refund: (id, amountCents) =>
    apiFetch(`/api/admin/lg/instances/${id}/refund`, {
      method: "POST",
      body: JSON.stringify(amountCents != null ? { amount_cents: amountCents } : {}),
    }),

  // Voucher Strategy 1.0, spec section 7: a refund locks the Gift before Mollie is called. These resolve a lock that did not finish.
  retryRefund: (id) => apiFetch(`/api/admin/lg/instances/${id}/refund/retry`, { method: "POST" }),
  reconcileRefund: (id) => apiFetch(`/api/admin/lg/instances/${id}/refund/reconcile`, { method: "POST" }),
  releaseRefund: (id, reason) =>
    apiFetch(`/api/admin/lg/instances/${id}/refund/release`, { method: "POST", body: JSON.stringify({ reason }) }),

  // Voucher Strategy 1.0: Admin verifies (or corrects) an Offer's t.w.v.; DELETE clears the verification.
  verifyGiftReferenceValue: (giftId, referenceValueCents) =>
    apiFetch(`/api/admin/lg/gifts/${giftId}/reference-value`, {
      method: "POST",
      body: JSON.stringify({ reference_value_cents: referenceValueCents }),
    }),
  clearGiftReferenceValue: (giftId) =>
    apiFetch(`/api/admin/lg/gifts/${giftId}/reference-value`, { method: "DELETE" }),

  getAttention: () => apiFetch(`/api/admin/lg/attention`),

  // LocalGifts 1.0 section 14: scheduled deliveries (upcoming / overdue), failures and cancellations.
  getDeliveries: ({ view = "upcoming", page = 1, limit = 25 } = {}) =>
    apiFetch(`/api/admin/lg/deliveries?view=${encodeURIComponent(view)}&page=${page}&limit=${limit}`),

  // Critical Blocker #1 — authoritative financial overview.
  // Optional locationId scopes to one location; without it returns platform-wide totals.
  // Returns: { payments_received_cents, refunded_cents, value_redeemed_cents,
  //            payable_cents, payouts_completed_cents, outstanding_balance_cents }
  getFinancialOverview: (locationId) => {
    const q = locationId ? `?location_id=${locationId}` : "";
    return apiFetch(`/api/admin/lg/financial-overview${q}`);
  },

  // Point 30 ("Post-payment failure recovery") — manual recovery for a
  // Mollie-confirmed-paid LG payment whose post-payment processing failed.
  retryStuckPayment: (id) => apiFetch(`/api/admin/lg/payments/${id}/retry`, { method: "POST" }),

  listReviews: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/lg/reviews${q ? `?${q}` : ""}`);
  },

  // Point 42 — Admin moderation of obvious abuse/spam.
  hideReview: (id, reason) =>
    apiFetch(`/api/admin/lg/reviews/${id}/hide`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  unhideReview: (id) =>
    apiFetch(`/api/admin/lg/reviews/${id}/unhide`, { method: "POST" }),

  // TASK 37 (Phase 8, part 4) — per-Gift review queue, not the same as
  // listReviews above (customer post-use ratings).
  listGiftReviews: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/lg/gift-reviews${q ? `?${q}` : ""}`);
  },

  approveGiftReview: (id, translationsConfirmed = false) =>
    apiFetch(`/api/admin/lg/gift-reviews/${id}/approve`, { method: "POST", body: JSON.stringify({ translations_confirmed: translationsConfirmed }) }),

  rejectGiftReview: (id, note) =>
    apiFetch(`/api/admin/lg/gift-reviews/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
};

