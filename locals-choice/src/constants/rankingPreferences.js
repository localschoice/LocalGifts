// Ranking Preferences — fixed 5-value enum per the backend brief (matching.service.js).
// Invalid values, duplicates, or >3 entries 400 server-side; the UI still hard-blocks a
// 4th selection itself rather than relying on that (see RankingPreferenceFields).
//
// No visual/behavioral distinction by design: best_value and independent_and_local are
// currently no-ops in ranking server-side, but that's a backend-only concern — all 5
// labels must look and behave identically here.
export const RANKING_PREFERENCE_OPTIONS = [
  { key: "highly_rated", label: { en: "Highly rated", nl: "Hoog gewaardeerd" } },
  { key: "loved_by_locals", label: { en: "Loved by locals", nl: "Geliefd bij locals" } },
  { key: "best_value", label: { en: "Best value", nl: "Beste prijs-kwaliteit" } },
  { key: "new_and_interesting", label: { en: "New & interesting", nl: "Nieuw & interessant" } },
  { key: "independent_and_local", label: { en: "Independent & local", nl: "Onafhankelijk & lokaal" } },
];

export const RANKING_PREFERENCES_MAX = 3;
