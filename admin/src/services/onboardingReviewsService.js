import { apiFetch } from "@/lib/api";

/** Onboarding Admin (Track 04, TASK 3) — Review Queue. Read-only (list/triage view only, no actions yet — task 4). */
export const onboardingReviewsService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/admin/onboarding/reviews${q ? `?${q}` : ""}`);
  },

  // TASK 4 — Review Detail.
  get: (partnerId) => apiFetch(`/api/admin/onboarding/reviews/${partnerId}`),
};
