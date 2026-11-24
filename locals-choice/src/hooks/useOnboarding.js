import { useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { onboardingService } from "../services/onboardingService";
import { useMe } from "./useAuth";

// Interests → Personal Preferences → Ranking Preferences (Ready is unnumbered,
// same as the old flow's Summary screen — see context/OnboardingContext.js).
//
// ⚠ profiles.onboarding_step's CHECK constraint still validates 1–5 server-side
// (the old 5-step numbering) — this needs a coordinated backend update to 1–3
// before shipping. Keep this in sync with ONBOARDING_TOTAL_STEPS in
// context/OnboardingContext.js.
const TOTAL_ONBOARDING_STEPS = 3;

// Gate for whether the logged-in user must go through onboarding, plus where
// to resume — GET /api/customer/me returns `onboarding_completed: boolean`
// and `onboarding_step: number | null` (last completed step, 1-3).
export function useOnboardingGate() {
  const { data: user, isLoading } = useMe();
  const needsOnboarding = !!user && user.onboarding_completed === false;
  const resumeStep = Math.min(
    Math.max((user?.onboarding_step ?? 0) + 1, 1),
    TOTAL_ONBOARDING_STEPS,
  );
  return { user, isLoading, needsOnboarding, resumeStep };
}

// POST /api/customer/onboarding/complete — fires on both "finish" and "skip";
// `skipped` is analytics-only, the endpoint always flips onboarding_completed.
export function useCompleteOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (skipped) => onboardingService.complete(skipped),
    onSuccess: () => {
      qc.setQueryData(keys.auth.me(), (prev) =>
        prev ? { ...prev, onboarding_completed: true } : prev,
      );
    },
  });
}
