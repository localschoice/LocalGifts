import React from "react";
import { OnboardingProvider, useOnboardingFlow, SUMMARY_STEP } from "../context/OnboardingContext";
import { usePreferences } from "../hooks/usePreferences";
import { DISTANCE_SLIDER_STEPS } from "../constants/discoverFilters";
import { NOTIFICATION_TYPES } from "../constants/notificationTypes";
import OnboardingInterests from "./onboarding/OnboardingInterests";
import OnboardingPersonalPreferences from "./onboarding/OnboardingPersonalPreferences";
import OnboardingRanking from "./onboarding/OnboardingRanking";
import OnboardingReady from "./onboarding/OnboardingReady";
import "../styles/Onboarding.css";

const ALL_NOTIFICATION_KEYS = NOTIFICATION_TYPES.map((t) => t.key);

const STEP_PAGES = {
  1: OnboardingInterests,
  2: OnboardingPersonalPreferences,
  3: OnboardingRanking,
  [SUMMARY_STEP]: OnboardingReady,
};

const OnboardingSteps = () => {
  const { step } = useOnboardingFlow();
  const StepPage = STEP_PAGES[step];
  return StepPage ? <StepPage /> : null;
};

// Full-screen onboarding flow — no Header/Footer/BottomNav. Rendered by App.js
// in place of the normal page tree whenever the logged-in user's `/me` response
// has onboarding_completed === false. `resumeStep` (from GET /me's
// onboarding_step) and the saved preferences prefill the flow so a user who
// closes mid-onboarding — or switches device — picks up where they left off
// instead of restarting. `onComplete` fires on finish or skip.
const Onboarding = ({ resumeStep = 1, onComplete }) => {
  const { data: prefs, isLoading } = usePreferences();

  // Preferences may still be loading the first time this mounts (right after
  // /me resolves) — a brief blank frame beats flashing step 1 then jumping.
  if (isLoading) return <main className="ob-page" />;

  const initialData = {
    areaSlugs: prefs?.area_slugs ?? [],
    cityNames: prefs?.city_names ?? [],
    categorySlugs: prefs?.category_slugs ?? [],
    cuisineNames: prefs?.cuisine_names ?? [],
    dietaryModes: Object.fromEntries(
      (prefs?.dietary_preferences ?? []).map((p) => [p.tag, p.mode]),
    ),
    distanceKm: prefs?.distance_preference_km ?? DISTANCE_SLIDER_STEPS[2],
    fulfilmentPreference: prefs?.fulfilment_preference ?? "no_preference",
    tableReservationPreference: prefs?.table_reservation_preference ?? "no_preference",
    notificationKeys: prefs?.notification_keys?.length ? prefs.notification_keys : ALL_NOTIFICATION_KEYS,
    rankingPreferences: prefs?.ranking_preferences ?? [],
  };

  return (
    <OnboardingProvider initialStep={resumeStep} initialData={initialData} onExit={onComplete}>
      <OnboardingSteps />
    </OnboardingProvider>
  );
};

export default Onboarding;
