import React, { useState } from "react";
import OnboardingLayout from "../../components/onboarding/OnboardingLayout";
import RankingPreferenceFields from "../../components/RankingPreferenceFields";
import { useOnboardingFlow } from "../../context/OnboardingContext";
import { useUpdatePreferences } from "../../hooks/usePreferences";

// Onboarding step 3 (final numbered step) — Ranking Preferences. Max-3
// multi-select from a fixed 5-value enum; "Save preferences" moves to the
// unnumbered Ready screen.
const OnboardingRanking = () => {
  const { step, totalSteps, data, updateData, goToSummary, goBack, skip } = useOnboardingFlow();
  const { mutate: savePreferences } = useUpdatePreferences();
  const [rankingPreferences, setRankingPreferences] = useState(data.rankingPreferences);

  const handleSave = () => {
    updateData({ rankingPreferences });
    savePreferences({ ranking_preferences: rankingPreferences, onboarding_step: 3 });
    goToSummary();
  };

  return (
    <OnboardingLayout
      step={step}
      totalSteps={totalSteps}
      title="What matters most to you?"
      subtitle="Pick up to 3 things we should prioritise when ranking places for you."
      onBack={goBack}
      onSkip={skip}
      ctaLabel="Save preferences"
      onCta={handleSave}
      onSkipLink={skip}
    >
      <RankingPreferenceFields
        selectedKeys={rankingPreferences}
        onChange={({ rankingPreferences: next }) => setRankingPreferences(next)}
      />
    </OnboardingLayout>
  );
};

export default OnboardingRanking;
