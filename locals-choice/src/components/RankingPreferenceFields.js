import React from "react";
import { Check } from "lucide-react";
import { RANKING_PREFERENCE_OPTIONS, RANKING_PREFERENCES_MAX } from "../constants/rankingPreferences";
import { useLocale } from "../context/LocaleContext";
import "../styles/RankingPreferenceFields.css";

// Shared ranking-preference picker — max-3 multi-select from the fixed 5-value
// enum. Selecting a 4th option is hard-blocked in the UI (remaining unchecked
// chips disable once 3 are picked) rather than relying on the API's 400, per
// the brief. Used by onboarding step 3 (Ranking Preferences) and Settings >
// Preferences.
const RankingPreferenceFields = ({ selectedKeys, onChange }) => {
  const { locale } = useLocale();
  const atMax = selectedKeys.length >= RANKING_PREFERENCES_MAX;

  const toggle = (key) => {
    const checked = selectedKeys.includes(key);
    if (!checked && atMax) return;
    const next = checked
      ? selectedKeys.filter((k) => k !== key)
      : [...selectedKeys, key];
    onChange({ rankingPreferences: next });
  };

  return (
    <div className="rpf">
      <div className="rpf-list">
        {RANKING_PREFERENCE_OPTIONS.map(({ key, label }) => {
          const checked = selectedKeys.includes(key);
          const disabled = !checked && atMax;
          return (
            <button
              type="button"
              key={key}
              className={`rpf-chip${checked ? " rpf-chip--checked" : ""}`}
              onClick={() => toggle(key)}
              disabled={disabled}
            >
              <span className={`rpf-checkbox${checked ? " rpf-checkbox--checked" : ""}`}>
                {checked && <Check size={13} strokeWidth={3} />}
              </span>
              <span className="rpf-label">{label[locale] ?? label.en}</span>
            </button>
          );
        })}
      </div>
      <span className="rpf-count">
        {selectedKeys.length}/{RANKING_PREFERENCES_MAX} selected
      </span>
    </div>
  );
};

export default RankingPreferenceFields;
