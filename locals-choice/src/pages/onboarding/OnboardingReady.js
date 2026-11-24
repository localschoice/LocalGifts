import React, { useMemo } from "react";
import { ArrowLeft, MapPin, Building2, UtensilsCrossed, ShoppingBag, Bell, Sparkles } from "lucide-react";
import { useOnboardingFlow } from "../../context/OnboardingContext";
import { useAreas } from "../../hooks/useAreas";
import { useCategories } from "../../hooks/useCategories";
import { useLocale } from "../../context/LocaleContext";
import { KNOWN_CATEGORY_TEXT } from "../../constants/categoryText";
import { NOTIFICATION_TYPES } from "../../constants/notificationTypes";
import { RANKING_PREFERENCE_OPTIONS } from "../../constants/rankingPreferences";
import { isEatDrinkSlug } from "../../constants/categorySlugs";
import "../../styles/OnboardingSummary.css";

const joinOrDash = (list) => (list.length ? list.join(", ") : "—");

// Step 4 — Ready. Unnumbered wrap-up screen shown after step 3 — no sticky
// header/progress, just a review of what was picked plus the two exit CTAs.
const OnboardingReady = () => {
  const { data, finish, goBack } = useOnboardingFlow();
  const { locale } = useLocale();
  const { data: apiAreas = [] } = useAreas();
  const { data: apiCategories = [] } = useCategories();

  const areaNames = useMemo(
    () => apiAreas.filter((a) => data.areaSlugs.includes(a.slug)).map((a) => a.name),
    [apiAreas, data.areaSlugs],
  );

  const categoryNames = useMemo(
    () =>
      apiCategories
        .filter((c) => data.categorySlugs.includes(c.slug))
        .map((c) => (KNOWN_CATEGORY_TEXT[c.slug]?.title ?? { en: c.name, nl: c.name_nl || c.name })[locale] ?? c.name),
    [apiCategories, data.categorySlugs, locale],
  );

  const rankingLabels = useMemo(
    () =>
      RANKING_PREFERENCE_OPTIONS.filter((o) => data.rankingPreferences.includes(o.key)).map(
        (o) => o.label[locale] ?? o.label.en,
      ),
    [data.rankingPreferences, locale],
  );

  const showsCuisines = data.categorySlugs.some(isEatDrinkSlug);

  const rows = [
    { key: "area", icon: MapPin, label: "Area", value: joinOrDash(areaNames) },
    { key: "cities", icon: Building2, label: "Cities", value: joinOrDash(data.cityNames) },
    { key: "categories", icon: UtensilsCrossed, label: "Categories", value: joinOrDash(categoryNames) },
    ...(showsCuisines
      ? [{
          key: "cuisines",
          icon: ShoppingBag,
          label: "Cuisines",
          value: data.cuisineNames.length ? `${data.cuisineNames.length} selected` : "—",
        }]
      : []),
    { key: "ranking", icon: Sparkles, label: "Ranking", value: joinOrDash(rankingLabels) },
    {
      key: "notifications",
      icon: Bell,
      label: "Notifications",
      value: `${data.notificationKeys.length} of ${NOTIFICATION_TYPES.length} types selected`,
    },
  ];

  return (
    <main className="obs-page">
      <div className="obs-wrap">
        <button type="button" className="obs-back-btn" onClick={goBack}>
          <ArrowLeft size={16} strokeWidth={2} />
          Back
        </button>

        <span className="obs-eyebrow">You're all set</span>

        <div className="obs-card">
          {rows.map(({ key, icon: Icon, label, value }) => (
            <div className="obs-row" key={key}>
              <span className="obs-row-left">
                <Icon size={17} strokeWidth={2} className="obs-row-ico" />
                <span className="obs-row-label">{label}</span>
              </span>
              <span className="obs-row-value">{value}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="obs-cta-btn"
          onClick={() => finish({ destination: "home" })}
        >
          Start Discovering
        </button>
        <button
          type="button"
          className="obs-account-link"
          onClick={() => finish({ destination: "profile" })}
        >
          Go to my account
        </button>

        <p className="obs-hint">
          You can change these preferences anytime in Profile → Preferences.
        </p>
      </div>
    </main>
  );
};

export default OnboardingReady;
