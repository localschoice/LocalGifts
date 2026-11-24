import React, { createContext, useContext, useMemo, useState } from "react";
import { DISTANCE_SLIDER_STEPS } from "../constants/discoverFilters";
import { NOTIFICATION_TYPES } from "../constants/notificationTypes";

const OnboardingContext = createContext(null);

// Interests → Personal Preferences → Ranking Preferences → Ready. Ready is the
// unnumbered wrap-up screen after step 3, same pattern the old 5-step flow used
// for its Summary screen.
//
// ⚠ profiles.onboarding_step's CHECK constraint on the backend still validates
// 1–5 (the old step count) — coordinate with backend before shipping this so it
// accepts 1–3 instead. Don't let this number drift from ONBOARDING_TOTAL_STEPS
// in hooks/useOnboarding.js.
export const ONBOARDING_TOTAL_STEPS = 3;
export const SUMMARY_STEP = "ready";

const ALL_NOTIFICATION_KEYS = NOTIFICATION_TYPES.map((t) => t.key);

const emptyData = {
  // Step 1 — Interests
  areaSlugs: [],
  cityNames: [],
  categorySlugs: [],
  // Step 2 — Personal Preferences
  cuisineNames: [],
  dietaryModes: {},
  distanceKm: DISTANCE_SLIDER_STEPS[2],
  fulfilmentPreference: "no_preference",
  tableReservationPreference: "no_preference",
  notificationKeys: ALL_NOTIFICATION_KEYS,
  // Step 3 — Ranking Preferences
  rankingPreferences: [],
};

// Holds in-memory answers across the 3 numbered onboarding steps (plus the
// unnumbered "ready" screen after step 3) so back/forward doesn't lose
// selections. `initialStep`/`initialData` seed this from the backend (resumed
// step + previously saved preferences) — see Onboarding.js. Each step's own
// PATCH /api/customer/preferences call is what actually persists progress;
// this context is just the in-memory mirror the UI reads from.
export function OnboardingProvider({ initialStep = 1, initialData = emptyData, onExit, children }) {
  const [step, setStep] = useState(initialStep);
  const [data, setData] = useState(initialData);

  const value = useMemo(
    () => ({
      step,
      totalSteps: ONBOARDING_TOTAL_STEPS,
      data,
      updateData: (patch) => setData((prev) => ({ ...prev, ...patch })),
      goNext: () =>
        setStep((s) => (typeof s === "number" && s < ONBOARDING_TOTAL_STEPS ? s + 1 : s)),
      goBack: () =>
        setStep((s) => {
          if (s === SUMMARY_STEP) return ONBOARDING_TOTAL_STEPS;
          return typeof s === "number" && s > 1 ? s - 1 : s;
        }),
      goToSummary: () => setStep(SUMMARY_STEP),
      skip: () => onExit && onExit({ skipped: true }),
      finish: (opts) => onExit && onExit({ skipped: false, ...opts }),
    }),
    [step, data, onExit],
  );

  return (
    <OnboardingContext.Provider value={value}>
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboardingFlow() {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error("useOnboardingFlow must be used within OnboardingProvider");
  return ctx;
}
