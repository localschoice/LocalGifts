import React, { useMemo } from "react";
import { Check } from "lucide-react";
import { useCategories } from "../hooks/useCategories";
import { getCuisineIcon } from "../constants/cuisineIcons";
import { EAT_DRINK_SLUGS } from "../constants/categorySlugs";
import "../styles/CuisineFields.css";

const EXTRA_OPTIONS = ["Other", "No preference"];

// Shared cuisine picker — used by onboarding step 2 and Settings > Preferences,
// scoped to the Eat & Drink category's subcategories plus two synthetic catch-all
// options. "No preference" is mutually exclusive with every other option.
// `categorySlug` is optional — omitted, it matches whichever Eat & Drink slug
// (EAT_DRINK_SLUGS) the live API actually returns, since that's environment-dependent.
const CuisineFields = ({ categorySlug, selectedNames, onChange }) => {
  const { data: apiCategories = [] } = useCategories();

  const cuisines = useMemo(() => {
    const cat = apiCategories.find((c) =>
      categorySlug ? c.slug === categorySlug : EAT_DRINK_SLUGS.includes(c.slug),
    );
    const names = (cat?.subcategories ?? [])
      .filter((s) => s.is_active !== false)
      .map((s) => s.name);
    return [...names, ...EXTRA_OPTIONS];
  }, [apiCategories, categorySlug]);

  const toggle = (name) => {
    if (name === "No preference") {
      onChange({ cuisineNames: selectedNames.includes(name) ? [] : [name] });
      return;
    }
    const withoutNoPreference = selectedNames.filter((n) => n !== "No preference");
    const next = withoutNoPreference.includes(name)
      ? withoutNoPreference.filter((n) => n !== name)
      : [...withoutNoPreference, name];
    onChange({ cuisineNames: next });
  };

  return (
    <div className="cui-grid">
      {cuisines.map((name) => {
        const Icon = getCuisineIcon(name);
        const checked = selectedNames.includes(name);
        return (
          <button
            type="button"
            key={name}
            className={`cui-tile${checked ? " cui-tile--checked" : ""}`}
            onClick={() => toggle(name)}
          >
            <span className={`cui-checkbox${checked ? " cui-checkbox--checked" : ""}`}>
              {checked && <Check size={11} strokeWidth={3} />}
            </span>
            <Icon size={22} strokeWidth={1.75} className="cui-icon" />
            <span className="cui-label">{name}</span>
          </button>
        );
      })}
    </div>
  );
};

export default CuisineFields;
