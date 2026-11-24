import React from "react";
import { DIETARY_TAG_OPTIONS, DIETARY_MODE_OPTIONS } from "../constants/discoverFilters";
import { useLocale } from "../context/LocaleContext";
import "../styles/Preferences.css";

const localeText = (bilingual, locale) => bilingual[locale] ?? bilingual.en;

// Shared dietary/allergen apply-mode picker — one <select> per tag, controlled
// via a { tag: mode } map. Used by Settings > Preferences and onboarding step 2
// (Personal Preferences). Untouched tags are simply absent from `modes`; callers
// decide what "unset" defaults to when they send the PATCH.
const DietaryPreferenceFields = ({ modes, onChange }) => {
  const { locale } = useLocale();

  const setMode = (tag, mode) => onChange({ ...modes, [tag]: mode });

  return (
    <div className="pref-dietary-list">
      {DIETARY_TAG_OPTIONS.map((opt) => (
        <div key={opt.key} className="pref-dietary-row">
          <span className="pref-dietary-row-label">{localeText(opt.label, locale)}</span>
          <select
            className="pref-dietary-row-select"
            value={modes[opt.key] ?? "do_not_apply"}
            onChange={(e) => setMode(opt.key, e.target.value)}
          >
            {DIETARY_MODE_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {localeText(m.label, locale)}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
};

export default DietaryPreferenceFields;
