import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import "../styles/Settings.css";
import "../styles/Preferences.css";
import AreasCitiesFields from "../components/AreasCitiesFields";
import CategoryFields from "../components/CategoryFields";
import CuisineFields from "../components/CuisineFields";
import NotificationFields from "../components/NotificationFields";
import DietaryPreferenceFields from "../components/DietaryPreferenceFields";
import DiscoverPreferenceFields from "../components/DiscoverPreferenceFields";
import RankingPreferenceFields from "../components/RankingPreferenceFields";
import { NOTIFICATION_TYPES } from "../constants/notificationTypes";
import { usePreferences, useUpdatePreferences } from "../hooks/usePreferences";
import Skeleton from "../components/Skeleton";
import { DISTANCE_SLIDER_STEPS } from "../constants/discoverFilters";
import { isEatDrinkSlug } from "../constants/categorySlugs";

const ALL_NOTIFICATION_KEYS = NOTIFICATION_TYPES.map((t) => t.key);

// Settings > Preferences — the same field components used across the onboarding
// flow, combined into one page with prefill + update instead of first-run
// continue/skip.
// `backPage` is where the header's back button and a successful save return to —
// defaults to the standalone /settings/preferences route's own parent ("settings"),
// but Dashboard.js's embedded "Preferences" sidebar entry passes "dashboard" instead
// so saving there doesn't kick the member out to the separate Settings page.
const Preferences = ({ onNavigate, backPage = "settings" }) => {
  const { data: prefs, isLoading } = usePreferences();
  const { mutate: savePreferences, isPending: isSaving } = useUpdatePreferences();

  const [areas, setAreas] = useState({ areaSlugs: [], cityNames: [] });
  const [categorySlugs, setCategorySlugs] = useState([]);
  const [cuisineNames, setCuisineNames] = useState([]);
  const [notificationKeys, setNotificationKeys] = useState(ALL_NOTIFICATION_KEYS);
  // Discover flow preferences (see the backend brief) — dietary_preferences is kept
  // as a tag→mode map locally for O(1) lookups, converted to the API's array shape
  // on save.
  const [dietaryModes, setDietaryModes] = useState({});
  const [distanceKm, setDistanceKm] = useState(DISTANCE_SLIDER_STEPS[2]);
  const [fulfilmentPreference, setFulfilmentPreference] = useState("no_preference");
  const [tableReservationPreference, setTableReservationPreference] = useState("no_preference");
  const [rankingPreferences, setRankingPreferences] = useState([]);

  // Seed local editable state once the saved preferences arrive.
  useEffect(() => {
    if (!prefs) return;
    setAreas({ areaSlugs: prefs.area_slugs ?? [], cityNames: prefs.city_names ?? [] });
    setCategorySlugs(prefs.category_slugs ?? []);
    setCuisineNames(prefs.cuisine_names ?? []);
    setNotificationKeys(
      prefs.notification_keys?.length ? prefs.notification_keys : ALL_NOTIFICATION_KEYS,
    );
    setDietaryModes(
      Object.fromEntries((prefs.dietary_preferences ?? []).map((p) => [p.tag, p.mode])),
    );
    if (prefs.distance_preference_km) setDistanceKm(prefs.distance_preference_km);
    setFulfilmentPreference(prefs.fulfilment_preference ?? "no_preference");
    setTableReservationPreference(prefs.table_reservation_preference ?? "no_preference");
    setRankingPreferences(prefs.ranking_preferences ?? []);
  }, [prefs]);

  const showsCuisines = categorySlugs.some(isEatDrinkSlug);

  const handleCategoryChange = ({ categorySlugs: next }) => {
    setCategorySlugs(next);
    if (!next.some(isEatDrinkSlug)) setCuisineNames([]);
  };

  const handleSave = () => {
    savePreferences(
      {
        area_slugs: areas.areaSlugs,
        city_names: areas.cityNames,
        category_slugs: categorySlugs,
        cuisine_names: cuisineNames,
        notification_keys: notificationKeys,
        // Only tags the customer actually set a mode for — dietaryModes starts as
        // whatever GET returned, so untouched tags aren't force-added.
        dietary_preferences: Object.entries(dietaryModes)
          .filter(([, mode]) => !!mode)
          .map(([tag, mode]) => ({ tag, mode })),
        distance_preference_km: distanceKm,
        fulfilment_preference: fulfilmentPreference,
        table_reservation_preference: tableReservationPreference,
        ranking_preferences: rankingPreferences,
      },
      { onSuccess: () => onNavigate && onNavigate(backPage) },
    );
  };

  return (
    <main className="set-page">
      <div className="set-wrap">
        <div className="set-head">
          <button
            type="button"
            className="set-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate(backPage)}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="set-title">Preferences</h1>
        </div>

        {isLoading ? (
          <>
            <section className="pref-section">
              <Skeleton h={20} w={160} r={6} style={{ marginBottom: 14 }} />
              <Skeleton h={80} r={12} />
            </section>
            <section className="pref-section">
              <Skeleton h={20} w={190} r={6} style={{ marginBottom: 14 }} />
              <Skeleton h={80} r={12} />
            </section>
            <section className="pref-section">
              <Skeleton h={20} w={150} r={6} style={{ marginBottom: 14 }} />
              <Skeleton h={80} r={12} />
            </section>
          </>
        ) : (
          <>
            <section className="pref-section">
              <h2 className="pref-section-title">Areas &amp; Cities</h2>
              <AreasCitiesFields
                selectedAreaSlugs={areas.areaSlugs}
                selectedCityNames={areas.cityNames}
                onChange={setAreas}
              />
            </section>

            <section className="pref-section">
              <h2 className="pref-section-title">Categories &amp; Cuisines</h2>
              <CategoryFields selectedSlugs={categorySlugs} onChange={handleCategoryChange} />
              {showsCuisines && (
                <div className="pref-subsection">
                  <span className="pref-subsection-label">Cuisines</span>
                  <CuisineFields
                    selectedNames={cuisineNames}
                    onChange={({ cuisineNames: next }) => setCuisineNames(next)}
                  />
                </div>
              )}
            </section>

            <section className="pref-section">
              <h2 className="pref-section-title">Dietary &amp; allergens</h2>
              <p className="pref-section-hint">
                Set how each applies to your Discover results — "For you" only affects
                the personalized view, "Always" applies everywhere.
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
              <h2 className="pref-section-title">Ranking preferences</h2>
              <p className="pref-section-hint">
                Pick up to 3 things that matter most when we rank places for you.
              </p>
              <RankingPreferenceFields
                selectedKeys={rankingPreferences}
                onChange={({ rankingPreferences: next }) => setRankingPreferences(next)}
              />
            </section>

            <section className="pref-section">
              <h2 className="pref-section-title">Notifications</h2>
              <NotificationFields
                selectedKeys={notificationKeys}
                onChange={({ notificationKeys: next }) => setNotificationKeys(next)}
              />
            </section>
          </>
        )}
      </div>

      {!isLoading && (
        <div className="pref-sticky-save">
          <button
            type="button"
            className="pref-save-btn"
            onClick={handleSave}
            disabled={isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </main>
  );
};

export default Preferences;
