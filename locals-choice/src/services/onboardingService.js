import { apiFetch } from "../lib/api";

export const onboardingService = {
  complete: (skipped) =>
    apiFetch("/api/customer/onboarding/complete", {
      method: "POST",
      body: JSON.stringify({ skipped }),
    }),
};
