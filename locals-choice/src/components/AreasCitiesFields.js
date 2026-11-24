import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe2, MapPin, Search } from "lucide-react";
import { useAreas } from "../hooks/useAreas";
import { LIVE_AREA_SLUG } from "../constants/areas";
import "../styles/AreasCitiesFields.css";

const CITIES_COLLAPSED_COUNT = 4;

// Shared Areas/Cities picker — used by the onboarding flow (step 1) and by the
// Settings > Preferences page, so it's controlled purely via props: no page-specific
// copy, navigation, or save logic lives in here.
//
// Locals Choice has only launched in one Area (LIVE_AREA_SLUG) — on a fresh/empty
// selection this auto-picks that Area (+ all its cities) and greys out every other
// Area so there's nothing to pick wrong. That lock only applies "as long as there's
// no other Area" already on the customer's saved preferences — an existing selection
// that includes another Area (e.g. from before this rule, or once LC actually expands)
// is left alone rather than silently overwritten.
const AreasCitiesFields = ({ selectedAreaSlugs, selectedCityNames, onChange }) => {
  const { data: areas = [], isLoading } = useAreas();
  const [citySearch, setCitySearch] = useState("");
  const [showAllCities, setShowAllCities] = useState(false);

  const realAreas = useMemo(
    () => areas.filter((a) => a.is_active !== false),
    [areas],
  );

  const hasOtherArea = selectedAreaSlugs.some((s) => s !== LIVE_AREA_SLUG);
  const onlyLiveAreaSelectable = !hasOtherArea;

  const citiesOf = (area) =>
    (area?.cities ?? []).filter((c) => c.is_active !== false).map((c) => c.name);

  // Fresh/empty selection — auto-select the live Area and all of its cities the
  // moment areas load, instead of making the customer do it themselves. Guarded by
  // a ref rather than just "selectedAreaSlugs is non-empty" — the Areas response can
  // arrive with `cities` not yet populated (a fetch/cache race), and locking onto
  // that would check the Area but leave every city unchecked with no way to retry.
  // Only lock once cities have actually been filled in; until then, keep re-checking
  // on every areas-data change instead of settling for an empty city list.
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (isLoading || autoSelectedRef.current) return;
    const isFreshSelection =
      selectedAreaSlugs.length === 0 ||
      (selectedAreaSlugs.length === 1 &&
        selectedAreaSlugs[0] === LIVE_AREA_SLUG &&
        selectedCityNames.length === 0);
    if (!isFreshSelection) {
      autoSelectedRef.current = true; // real selection already present — leave it alone
      return;
    }
    const liveArea = realAreas.find((a) => a.slug === LIVE_AREA_SLUG);
    if (!liveArea) return;
    const liveCityNames = citiesOf(liveArea);
    if (liveCityNames.length === 0) return; // cities not populated on this response yet — retry later
    onChange({ areaSlugs: [LIVE_AREA_SLUG], cityNames: liveCityNames });
    autoSelectedRef.current = true;
  }, [isLoading, realAreas, selectedAreaSlugs, selectedCityNames]); // eslint-disable-line react-hooks/exhaustive-deps

  const allSelected =
    realAreas.length > 0 && realAreas.every((a) => selectedAreaSlugs.includes(a.slug));

  const availableCities = useMemo(() => {
    const selectedAreas = allSelected
      ? realAreas
      : realAreas.filter((a) => selectedAreaSlugs.includes(a.slug));
    const seen = new Map();
    selectedAreas.forEach((area) => {
      (area.cities ?? [])
        .filter((c) => c.is_active !== false)
        .forEach((c) => seen.set(c.name, c));
    });
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [realAreas, selectedAreaSlugs, allSelected]);

  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return availableCities;
    return availableCities.filter((c) => c.name.toLowerCase().includes(q));
  }, [availableCities, citySearch]);

  const visibleCities = showAllCities
    ? filteredCities
    : filteredCities.slice(0, CITIES_COLLAPSED_COUNT);

  // A non-live Area is greyed out (unselectable) while the customer has no other
  // Area already saved — see the component-level note above.
  const isDisabledArea = (slug) => slug !== LIVE_AREA_SLUG && onlyLiveAreaSelectable;

  const toggleArea = (slug) => {
    if (isDisabledArea(slug)) return;
    if (slug === "all") {
      if (isDisabledArea("all")) return;
      onChange({
        areaSlugs: allSelected ? [] : realAreas.map((a) => a.slug),
        // Selecting "All" auto-selects every city too, same as picking one Area does.
        cityNames: allSelected ? [] : Array.from(new Set(realAreas.flatMap(citiesOf))),
      });
      return;
    }
    const isSelected = selectedAreaSlugs.includes(slug);
    const next = isSelected
      ? selectedAreaSlugs.filter((s) => s !== slug)
      : [...selectedAreaSlugs, slug];
    const nextAreas = realAreas.filter((a) => next.includes(a.slug));
    const stillValidCities = new Set(nextAreas.flatMap(citiesOf));
    const nextCityNames = isSelected
      // Deselecting an Area — drop cities that no longer belong to any selected Area.
      ? selectedCityNames.filter((c) => stillValidCities.has(c))
      // Selecting an Area — auto-select all of its cities alongside whatever was
      // already picked.
      : Array.from(new Set([...selectedCityNames, ...citiesOf(realAreas.find((a) => a.slug === slug))]));
    onChange({ areaSlugs: next, cityNames: nextCityNames });
  };

  const toggleCity = (name) => {
    const next = selectedCityNames.includes(name)
      ? selectedCityNames.filter((c) => c !== name)
      : [...selectedCityNames, name];
    onChange({ areaSlugs: selectedAreaSlugs, cityNames: next });
  };

  return (
    <div className="acf">
      <div className="acf-section">
        <span className="acf-section-label">Areas</span>
        <div className="acf-area-list">
          {isLoading && <div className="acf-loading">Loading areas…</div>}

          {realAreas.map((area) => {
            const checked = allSelected || selectedAreaSlugs.includes(area.slug);
            const disabled = isDisabledArea(area.slug);
            return (
              <button
                type="button"
                key={area.slug}
                className={`acf-area-row${disabled ? " acf-area-row--disabled" : ""}`}
                onClick={() => toggleArea(area.slug)}
                disabled={disabled}
              >
                <span className={`acf-checkbox${checked ? " acf-checkbox--checked" : ""}`}>
                  {checked && <Check size={13} strokeWidth={3} />}
                </span>
                <span className="acf-area-ico"><MapPin size={17} strokeWidth={2} /></span>
                <span className="acf-area-name">{area.name}</span>
                {disabled && <span className="acf-coming-soon-badge">Coming soon</span>}
              </button>
            );
          })}

          <button
            type="button"
            className={`acf-area-row${isDisabledArea("all") ? " acf-area-row--disabled" : ""}`}
            onClick={() => toggleArea("all")}
            disabled={isDisabledArea("all")}
          >
            <span className={`acf-checkbox${allSelected ? " acf-checkbox--checked" : ""}`}>
              {allSelected && <Check size={13} strokeWidth={3} />}
            </span>
            <span className="acf-area-ico"><Globe2 size={17} strokeWidth={2} /></span>
            <span className="acf-area-name">All Areas</span>
          </button>
        </div>
      </div>

      <div className="acf-section">
        <span className="acf-section-label">
          Cities <span className="acf-section-hint">(showing cities in your selected Area(s))</span>
        </span>

        <div className="acf-search">
          <Search size={16} strokeWidth={2} className="acf-search-ico" />
          <input
            type="text"
            placeholder="Search cities"
            value={citySearch}
            onChange={(e) => setCitySearch(e.target.value)}
          />
        </div>

        <div className="acf-city-list">
          {availableCities.length === 0 && (
            <div className="acf-loading">Select an area to see its cities</div>
          )}
          {visibleCities.map((city) => {
            const checked = selectedCityNames.includes(city.name);
            return (
              <button
                type="button"
                key={city.name}
                className="acf-city-row"
                onClick={() => toggleCity(city.name)}
              >
                <span className={`acf-checkbox${checked ? " acf-checkbox--checked" : ""}`}>
                  {checked && <Check size={13} strokeWidth={3} />}
                </span>
                <span className="acf-city-name">{city.name}</span>
              </button>
            );
          })}
        </div>

        {filteredCities.length > CITIES_COLLAPSED_COUNT && (
          <button
            type="button"
            className="acf-show-more"
            onClick={() => setShowAllCities((s) => !s)}
          >
            {showAllCities ? "Show less" : "Show more"}
            <ChevronDown
              size={15}
              strokeWidth={2}
              className={`acf-show-more-chevron${showAllCities ? " acf-show-more-chevron--open" : ""}`}
            />
          </button>
        )}
      </div>
    </div>
  );
};

export default AreasCitiesFields;
