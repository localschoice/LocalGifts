import React, { useState } from "react";
import OnboardingLayout from "../../components/onboarding/OnboardingLayout";
import AreasCitiesFields from "../../components/AreasCitiesFields";
import CategoryFields from "../../components/CategoryFields";
import { useOnboardingFlow } from "../../context/OnboardingContext";
import { useUpdatePreferences } from "../../hooks/usePreferences";
import "../../styles/Preferences.css";

// Onboarding step 1 — Interests. Areas/Cities + Categories on one screen (the
// field components themselves are shared with Settings > Preferences); no
// input is required to continue, matching "largely skippable at every step".
const OnboardingInterests = () => {
  const { step, totalSteps, data, updateData, goNext, skip } = useOnboardingFlow();
  const { mutate: savePreferences } = useUpdatePreferences();
  const [areas, setAreas] = useState({
    areaSlugs: data.areaSlugs,
    cityNames: data.cityNames,
  });
  const [categorySlugs, setCategorySlugs] = useState(data.categorySlugs);

  const handleContinue = () => {
    updateData({ areaSlugs: areas.areaSlugs, cityNames: areas.cityNames, categorySlugs });
    savePreferences({
      area_slugs: areas.areaSlugs,
      city_names: areas.cityNames,
      category_slugs: categorySlugs,
      onboarding_step: 1,
    });
    goNext();
  };

  return (
    <OnboardingLayout
      step={step}
      totalSteps={totalSteps}
      title="What are you interested in?"
      subtitle="Choose the Areas, Cities and types of places you want updates from."
      onSkip={skip}
      ctaLabel="Continue"
      onCta={handleContinue}
      onSkipLink={skip}
    >
      <section className="pref-section">
        <h2 className="pref-section-title">Areas &amp; Cities</h2>
        <AreasCitiesFields
          selectedAreaSlugs={areas.areaSlugs}
          selectedCityNames={areas.cityNames}
          onChange={setAreas}
        />
      </section>

      <section className="pref-section">
        <h2 className="pref-section-title">Categories</h2>
        <CategoryFields
          selectedSlugs={categorySlugs}
          onChange={({ categorySlugs: next }) => setCategorySlugs(next)}
        />
      </section>
    </OnboardingLayout>
  );
};

export default OnboardingInterests;
