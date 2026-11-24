import React, { useMemo } from "react";
import { Check } from "lucide-react";
import { useCategories } from "../hooks/useCategories";
import { getCategoryIcon, getCategoryColor } from "../constants/categoryIcons";
import { KNOWN_CATEGORY_TEXT, GENERIC_CATEGORY_DESC } from "../constants/categoryText";
import { canonicalCategorySlug } from "../constants/categorySlugs";
import { useLocale } from "../context/LocaleContext";
import "../styles/CategoryFields.css";

// Shared category picker — used by onboarding step 2. Selection is multi-select,
// controlled purely via props so it can be reused wherever a "which categories
// interest you" preference needs editing (e.g. a future Settings section).
const CategoryFields = ({ selectedSlugs, onChange }) => {
  const { locale } = useLocale();
  const { data: apiCategories = [], isLoading } = useCategories();

  const categories = useMemo(
    () =>
      apiCategories
        .filter((c) => c.is_active !== false)
        .map((c) => {
          // Icon/color/desc keyed by the CANONICAL concept (id-matched for
          // Groceries/Services, rename-proof — see categorySlugs.js) so a
          // rename can't silently degrade these to the generic fallback
          // look, same class of fix as Locations.js/LocalDiscoverySection.js.
          // `title` was already safely falling back to the real `c.name`
          // for any slug KNOWN_CATEGORY_TEXT doesn't recognize.
          const canonicalKey = canonicalCategorySlug(c);
          const known = KNOWN_CATEGORY_TEXT[canonicalKey];
          return {
            slug: c.slug,
            icon: getCategoryIcon(canonicalKey),
            color: getCategoryColor(canonicalKey),
            title: locale === "nl" ? c.name_nl || c.name : c.name,
            desc: (known?.desc ?? GENERIC_CATEGORY_DESC)[locale] ?? GENERIC_CATEGORY_DESC.en,
          };
        }),
    [apiCategories, locale],
  );

  const toggleCategory = (slug) => {
    const next = selectedSlugs.includes(slug)
      ? selectedSlugs.filter((s) => s !== slug)
      : [...selectedSlugs, slug];
    onChange({ categorySlugs: next });
  };

  return (
    <div className="cf">
      {isLoading && <div className="cf-loading">Loading categories…</div>}

      <div className="cf-list">
        {categories.map(({ slug, icon: Icon, color, title, desc }) => {
          const checked = selectedSlugs.includes(slug);
          return (
            <button
              type="button"
              key={slug}
              className={`cf-card${checked ? " cf-card--checked" : ""}`}
              onClick={() => toggleCategory(slug)}
            >
              <span className={`cf-icon cf-icon--${color}`}>
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="cf-body">
                <span className="cf-title">{title}</span>
                <span className="cf-desc">{desc}</span>
              </span>
              <span className={`cf-checkbox${checked ? " cf-checkbox--checked" : ""}`}>
                {checked && <Check size={13} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CategoryFields;
