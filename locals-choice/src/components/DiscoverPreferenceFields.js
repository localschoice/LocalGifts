import React from "react";
import {
  DISTANCE_SLIDER_STEPS,
  FULFILMENT_PREF_OPTIONS,
  TABLE_RESERVATION_OPTIONS,
} from "../constants/discoverFilters";
import { useLocale } from "../context/LocaleContext";
import "../styles/Preferences.css";

const localeText = (bilingual, locale) => bilingual[locale] ?? bilingual.en;

// Shared distance / fulfilment / table-reservation picker — the rest of
// "Discover preferences". Used by Settings > Preferences and onboarding step 2
// (Personal Preferences).
const DiscoverPreferenceFields = ({
  distanceKm,
  onDistanceChange,
  fulfilmentPreference,
  onFulfilmentChange,
  tableReservationPreference,
  onTableReservationChange,
}) => {
  const { locale } = useLocale();

  return (
    <>
      <div className="pref-subsection">
        <span className="pref-subsection-label">Distance</span>
        <input
          type="range"
          className="pref-distance-slider"
          min={DISTANCE_SLIDER_STEPS[0]}
          max={DISTANCE_SLIDER_STEPS[DISTANCE_SLIDER_STEPS.length - 1]}
          step={1}
          value={distanceKm}
          onChange={(e) => onDistanceChange(Number(e.target.value))}
        />
        <span className="pref-distance-value">{distanceKm} km</span>
      </div>

      <div className="pref-subsection">
        <span className="pref-subsection-label">Delivery / pickup preference</span>
        <div className="pref-choice-row">
          {FULFILMENT_PREF_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.value}
              className={`pref-choice-chip${fulfilmentPreference === opt.value ? " pref-choice-chip--active" : ""}`}
              onClick={() => onFulfilmentChange(opt.value)}
            >
              {localeText(opt.label, locale)}
            </button>
          ))}
        </div>
      </div>

      <div className="pref-subsection">
        <span className="pref-subsection-label">Table reservation preference</span>
        <div className="pref-choice-row">
          {TABLE_RESERVATION_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.value}
              className={`pref-choice-chip${tableReservationPreference === opt.value ? " pref-choice-chip--active" : ""}`}
              onClick={() => onTableReservationChange(opt.value)}
            >
              {localeText(opt.label, locale)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
};

export default DiscoverPreferenceFields;
