import React, { useState } from "react";
import OnboardingLayout from "../../components/onboarding/OnboardingLayout";
import CuisineFields from "../../components/CuisineFields";
import DietaryPreferenceFields from "../../components/DietaryPreferenceFields";
import DiscoverPreferenceFields from "../../components/DiscoverPreferenceFields";
import NotificationFields from "../../components/NotificationFields";
import { useOnboardingFlow } from "../../context/OnboardingContext";
import { useUpdatePreferences } from "../../hooks/usePreferences";
import { isEatDrinkSlug } from "../../constants/categorySlugs";
import "../../styles/Preferences.css";

// Onboarding step 2 — Personal Preferences. Wired to the existing flat
// preference fields (cuisine, dietary, distance, fulfilment, table
// reservation, notifications) — true per-category dynamic questions
// (preference_groups/preference_options) are a separate, not-yet-started
// backend task, per the brief.
const OnboardingPersonalPreferences = () => {
  const { step, totalSteps, data, updateData, goNext, goBack, skip } = useOnboardingFlow();
  const { mutate: savePreferences } = useUpdatePreferences();
  const [cuisineNames, setCuisineNames] = useState(data.cuisineNames);
  const [dietaryModes, setDietaryModes] = useState(data.dietaryModes);
  const [distanceKm, setDistanceKm] = useState(data.distanceKm);
  const [fulfilmentPreference, setFulfilmentPreference] = useState(data.fulfilmentPreference);
  const [tableReservationPreference, setTableReservationPreference] = useState(
    data.tableReservationPreference,
  );
  const [notificationKeys, setNotificationKeys] = useState(data.notificationKeys);

  const showsCuisines = data.categorySlugs.some(isEatDrinkSlug);

  const handleContinue = () => {
    updateData({
      cuisineNames,
      dietaryModes,
      distanceKm,
      fulfilmentPreference,
      tableReservationPreference,
      notificationKeys,
    });
    savePreferences({
      cuisine_names: cuisineNames,
      dietary_preferences: Object.entries(dietaryModes)
        .filter(([, mode]) => !!mode)
        .map(([tag, mode]) => ({ tag, mode })),
      distance_preference_km: distanceKm,
      fulfilment_preference: fulfilmentPreference,
      table_reservation_preference: tableReservationPreference,
      notification_keys: notificationKeys,
      onboarding_step: 2,
    });
    goNext();
  };

  return (
    <OnboardingLayout
      step={step}
      totalSteps={totalSteps}
      title="Tell us your personal preferences"
      subtitle="This helps us tailor what we show you — you can always change these later."
      onBack={goBack}
      onSkip={skip}
      ctaLabel="Continue"
      onCta={handleContinue}
      onSkipLink={skip}
    >
      {showsCuisines && (
        <section className="pref-section">
          <h2 className="pref-section-title">Cuisines</h2>
          <CuisineFields
            selectedNames={cuisineNames}
            onChange={({ cuisineNames: next }) => setCuisineNames(next)}
          />
        </section>
      )}

      <section className="pref-section">
        <h2 className="pref-section-title">Dietary &amp; allergens</h2>
        <p className="pref-section-hint">
          Set how each applies to your Discover results — "For you" only affects the
          personalized view, "Always" applies everywhere.
        </p>
        <DietaryPreferenceFields modes={dietaryModes} onChange={setDietaryModes} />
      </section>

      <section className="pref-section">
        <h2 className="pref-section-title">Discover preferences</h2>
        <DiscoverPreferenceFields
          distanceKm={distanceKm}
          onDistanceChange={setDistanceKm}
          fulfilmentPreference={fulfilmentPreference}
          onFulfilmentChange={setFulfilmentPreference}
          tableReservationPreference={tableReservationPreference}
          onTableReservationChange={setTableReservationPreference}
        />
      </section>

      <section className="pref-section">
        <h2 className="pref-section-title">Notifications</h2>
        <NotificationFields
          selectedKeys={notificationKeys}
          onChange={({ notificationKeys: next }) => setNotificationKeys(next)}
        />
      </section>
    </OnboardingLayout>
  );
};

export default OnboardingPersonalPreferences;
