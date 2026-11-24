import React from "react";
import { X, MapPin, Navigation, Check, ArrowLeft, Search, ChevronLeft, ChevronRight } from "lucide-react";
import "../styles/FiltersModal.css";
import {
  PLACE_TYPE_OPTIONS,
  MEAL_TIME_OPTIONS,
  DIETARY_TAG_OPTIONS,
  CUISINE_OPTIONS,
  STORE_TYPE_OPTIONS,
  PRODUCT_TAG_OPTIONS,
  FEATURES_OPTIONS,
  EXPERIENCE_TYPE_OPTIONS,
  SUITABLE_FOR_OPTIONS,
  INDOOR_OUTDOOR_OPTIONS,
  SERVICE_LOCATION_OPTIONS,
  SMART_CHIPS_BY_CATEGORY,
  DISTANCE_SLIDER_STEPS,
  DISTANCE_SLIDER_UNLIMITED,
} from "../constants/discoverFilters";

const localeText = (bilingual, locale) => bilingual[locale] ?? bilingual.en;

// Today's date as YYYY-MM-DD in the visitor's local time — matches what a native
// <input type="date"> min/value expects and what GET /api/locations' visit_date wants.
const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// One row of multi-select chips with a "More" button — shared by Place type / Cuisine
// / Meal time / Dietary / etc. sections below. Per the UI contract's "More" subflow
// (a dedicated full-screen search + checkbox list), "More" now hands off to that via
// `onMore` instead of revealing the rest inline; `onMore` is optional so ChipRow still
// degrades to the old inline-reveal behavior if a caller doesn't pass it.
const ChipRow = ({ options, activeKeys, onToggle, locale, moreLabel, initialVisible = 5, onMore }) => {
  const [showAll, setShowAll] = React.useState(false);
  const visible = showAll ? options : options.slice(0, initialVisible);
  const hasMore = options.length > initialVisible;
  return (
    <div className="fm-chip-row">
      {visible.map((opt) => (
        <button
          key={opt.key}
          type="button"
          className={`fm-chip${activeKeys.includes(opt.key) ? " fm-chip--active" : ""}`}
          onClick={() => onToggle(opt.key)}
        >
          {localeText(opt.label, locale)}
        </button>
      ))}
      {!showAll && hasMore && (
        <button type="button" className="fm-chip fm-chip--outline" onClick={() => (onMore ? onMore() : setShowAll(true))}>
          {moreLabel}
        </button>
      )}
    </div>
  );
};

// Full-screen "More" subflow — search + checkbox list for any ChipRow's overflow
// options, per the UI contract's dedicated Sort/Date/More subflow screens. Edits the
// same live field as the chip row it was opened from (no separate draft — same
// live-apply model as the rest of the sheet, see the module doc comment below).
const MoreSubflow = ({ title, options, activeKeys, onToggle, locale, onDone, onBack, doneLabel, searchPlaceholder }) => {
  const [query, setQuery] = React.useState("");
  const filtered = query.trim()
    ? options.filter((opt) => localeText(opt.label, locale).toLowerCase().includes(query.trim().toLowerCase()))
    : options;
  return (
    <>
      <div className="fm-header">
        <div className="fm-header-title-row">
          <button type="button" className="fm-subflow-back" aria-label="Back" onClick={onBack}>
            <ArrowLeft size={18} strokeWidth={2} />
          </button>
          <h2 className="fm-title">{title}</h2>
        </div>
        <button type="button" className="fm-close-btn" aria-label="Close" onClick={onBack}>
          <X size={20} strokeWidth={2} />
        </button>
      </div>
      <div className="fm-body">
        <div className="fm-search-field">
          <Search size={16} strokeWidth={2} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
          />
        </div>
        <div className="fm-checkbox-list">
          {filtered.map((opt) => {
            const checked = activeKeys.includes(opt.key);
            return (
              <button key={opt.key} type="button" className="fm-checkbox-row" onClick={() => onToggle(opt.key)}>
                <span className={`fm-checkbox${checked ? " fm-checkbox--checked" : ""}`}>
                  {checked && <Check size={13} strokeWidth={3} />}
                </span>
                <span>{localeText(opt.label, locale)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="fm-footer">
        <button type="button" className="fm-show-btn" onClick={onDone}>
          {doneLabel}
        </button>
      </div>
    </>
  );
};

// Full-screen Sort subflow — radio list, per the UI contract's dedicated sort screen.
const SortSubflow = ({ sortBy, setSortBy, userCoords, locatingUser, t, onBack }) => {
  const options = [
    { key: "recommended", label: t("filters.sort_recommended", "Recommended") },
    { key: "nearest", label: t("filters.sort_nearest", "Nearest"), hint: !userCoords ? t("filters_modal.sort_nearest_hint", "Requires Nearby or an address") : null },
    { key: "rating", label: t("filters.sort_rating", "Highest Rated") },
    { key: "new", label: t("filters.sort_new", "New") },
    { key: "az", label: t("filters.sort_az", "A–Z") },
  ];
  return (
    <>
      <div className="fm-header">
        <div className="fm-header-title-row">
          <button type="button" className="fm-subflow-back" aria-label="Back" onClick={onBack}>
            <ArrowLeft size={18} strokeWidth={2} />
          </button>
          <h2 className="fm-title">{t("filters_modal.sort_title", "Sort by")}</h2>
        </div>
        <button type="button" className="fm-close-btn" aria-label="Close" onClick={onBack}>
          <X size={20} strokeWidth={2} />
        </button>
      </div>
      <div className="fm-body">
        <div className="fm-radio-list">
          {options.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className="fm-radio-row"
              disabled={opt.key === "nearest" && !userCoords && !locatingUser}
              onClick={() => setSortBy(opt.key)}
            >
              <span className={`fm-radio${sortBy === opt.key ? " fm-radio--checked" : ""}`} />
              <span className="fm-radio-text">
                <span>{opt.label}</span>
                {opt.hint && <span className="fm-radio-hint">{opt.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="fm-footer">
        <button type="button" className="fm-show-btn" onClick={onBack}>
          {t("filters_modal.done", "Done")}
        </button>
      </div>
    </>
  );
};

// Full-screen Date & time subflow — month calendar grid + time chips, per the UI
// contract, replacing the old bare <input type="date">/<input type="time">.
const DateTimeSubflow = ({ visitDate, setVisitDate, visitTime, setVisitTime, locale, t, onBack, onDone }) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [viewMonth, setViewMonth] = React.useState(() => {
    const base = visitDate ? new Date(visitDate) : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const pad = (n) => String(n).padStart(2, "0");
  const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const firstWeekday = (viewMonth.getDay() + 6) % 7; // Monday-first grid
  const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthLabel = viewMonth.toLocaleDateString(locale === "nl" ? "nl-NL" : "en-US", { month: "long", year: "numeric" });
  const dayLabels = locale === "nl"
    ? ["ma", "di", "wo", "do", "vr", "za", "zo"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const timeSlots = ["12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"];

  return (
    <>
      <div className="fm-header">
        <div className="fm-header-title-row">
          <button type="button" className="fm-subflow-back" aria-label="Back" onClick={onBack}>
            <ArrowLeft size={18} strokeWidth={2} />
          </button>
          <h2 className="fm-title">{t("filters_modal.datetime_title", "Date & time")}</h2>
        </div>
        <button type="button" className="fm-close-btn" aria-label="Close" onClick={onBack}>
          <X size={20} strokeWidth={2} />
        </button>
      </div>
      <div className="fm-body">
        <button
          type="button"
          className={`fm-chip${visitDate === toIso(today) ? " fm-chip--active" : ""}`}
          onClick={() => setVisitDate(toIso(today))}
        >
          {t("filters_modal.when_today", "Today")}
        </button>

        <div className="fm-calendar-nav">
          <button
            type="button"
            className="fm-calendar-nav-btn"
            aria-label="Previous month"
            onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
          >
            <ChevronLeft size={18} strokeWidth={2} />
          </button>
          <span className="fm-calendar-month-label">{monthLabel}</span>
          <button
            type="button"
            className="fm-calendar-nav-btn"
            aria-label="Next month"
            onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
          >
            <ChevronRight size={18} strokeWidth={2} />
          </button>
        </div>
        <div className="fm-calendar-grid fm-calendar-grid--labels">
          {dayLabels.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="fm-calendar-grid">
          {cells.map((day, i) => {
            if (day == null) return <span key={`empty-${i}`} />;
            const date = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day);
            const iso = toIso(date);
            const isPast = date < today;
            const isSelected = visitDate === iso;
            return (
              <button
                key={iso}
                type="button"
                className={`fm-calendar-day${isSelected ? " fm-calendar-day--selected" : ""}`}
                disabled={isPast}
                onClick={() => setVisitDate(iso)}
              >
                {day}
              </button>
            );
          })}
        </div>

        <p className="fm-section-label">{t("filters_modal.time_label", "Time")}</p>
        <div className="fm-chip-row">
          {timeSlots.map((slot) => (
            <button
              key={slot}
              type="button"
              className={`fm-chip${visitTime === slot ? " fm-chip--active" : ""}`}
              onClick={() => setVisitTime((t2) => (t2 === slot ? null : slot))}
            >
              {slot}
            </button>
          ))}
        </div>
        <p className="fm-when-hint">
          {t("filters_modal.when_hint", "Shows places open or available then — not a confirmed reservation.")}
        </p>
      </div>
      <div className="fm-footer">
        <button type="button" className="fm-show-btn" onClick={onDone}>
          {t("filters_modal.done", "Done")}
        </button>
      </div>
    </>
  );
};

// Full-screen (mobile) / centered (desktop) Filters modal — one adaptive sheet per
// the brief's §3. Edits apply live to the same filter state the page already
// renders behind it, but the page snapshots that state before opening and restores
// it on Cancel/X (see Locations.js's openFiltersModal/cancelFiltersModal) — so from
// the customer's point of view, X still discards everything changed since opening
// (brief §4), and "Show N places" simply keeps what's already showing.
const FiltersModal = ({
  open,
  onClose,
  onCancel,
  locale,
  t,
  resultCount,
  onReset,

  // Category — single-select, replaces the category-specific block below it
  // (brief §3). Location — read-only summary of the header context bar's current
  // Area/Place/Nearby/Delivery state, plus a "Use current location" shortcut; the
  // full picker stays on the header bar itself, not duplicated here.
  mainCategories,
  mainCategory,
  onSelectCategory,
  locationSummary,
  onUseCurrentLocation,
  // Distance section context (Phase 5) — an origin card (checkmark + label/value)
  // shown above the slider when the active mode has a concrete point to measure
  // from (Nearby/Delivery), plus a relabeled section title. Both null for Area/Place,
  // where the mockup shows no origin card and the generic "Distance" title.
  distanceOrigin,
  distanceSectionTitle,

  isEatDrinkCategory,
  isGroceriesCategory,
  isExperiencesCategory,
  isServicesCategory,

  availableSubcategories,
  activeCategories,
  toggleCategory,

  activeCuisines,
  toggleCuisine,
  activePlaceTypes,
  togglePlaceType,
  activeMealTimes,
  toggleMealTime,

  activeDietary,
  toggleDietary,
  preferenceDietaryTags,
  onApplyPreferenceDietary,
  onClearPreferenceDietary,

  activeFulfilment,
  toggleFulfilment,
  fulfilmentTypes,
  showFulfilment,

  activeStoreType,
  toggleStoreType,
  activeProductTags,
  toggleProductTag,
  activeFeatures,
  toggleFeature,
  activeExperienceType,
  toggleExperienceType,
  activeSuitableFor,
  toggleSuitableFor,
  activeIndoorOutdoor,
  toggleIndoorOutdoor,
  activeServiceLocation,
  toggleServiceLocation,

  openNow,
  setOpenNow,
  visitDate,
  setVisitDate,
  visitTime,
  setVisitTime,

  sortBy,
  setSortBy,
  lcBenefit,
  setLcBenefit,

  distanceKm,
  onDistanceChange,
  userCoords,
  locatingUser,
}) => {
  // Full-screen subflow stack (UI contract's Sort/Date & time/"More" screens) — at
  // most one level deep, since none of these open another subflow from inside
  // themselves. null | "sort" | "datetime" | { type: "more", ...ChipRow's own props }.
  // Edits inside a subflow apply live to the exact same fields as the rest of the
  // sheet (see the module doc comment) — closing a subflow never discards anything
  // beyond what the sheet's own X already would.
  const [subflow, setSubflow] = React.useState(null);
  const closeSubflow = () => setSubflow(null);
  const openMore = (title, options, activeKeys, toggle) =>
    setSubflow({ type: "more", title, options, activeKeys, toggle });

  if (!open) return null;

  const activeCount =
    activeCategories.length +
    activeCuisines.length +
    activePlaceTypes.length +
    activeMealTimes.length +
    activeDietary.length +
    activeFulfilment.length +
    activeStoreType.length +
    activeProductTags.length +
    activeFeatures.length +
    activeExperienceType.length +
    activeSuitableFor.length +
    activeIndoorOutdoor.length +
    activeServiceLocation.length +
    (openNow ? 1 : 0) +
    (visitDate ? 1 : 0) +
    (distanceKm != null ? 1 : 0);

  const usingPreferenceDietary =
    preferenceDietaryTags.length > 0 && preferenceDietaryTags.every((tag) => activeDietary.includes(tag));

  const whenValue = visitDate && visitDate !== todayIso()
    ? "choose"
    : visitDate === todayIso()
      ? "today"
      : openNow
        ? "open_now"
        : null;

  const handleWhenSelect = (key) => {
    if (key === "open_now") {
      setOpenNow((v) => !v);
      return;
    }
    if (key === "today") {
      setVisitDate((d) => (d === todayIso() ? null : todayIso()));
      setVisitTime(null);
      return;
    }
    // "choose" — opens the Date & time subflow; visitDate/visitTime are only set once
    // the customer actually picks a value there.
    setSubflow("datetime");
  };

  // Next Saturday's date (today counts if it's already Saturday) — "This weekend" has
  // no real range concept since visitDate is a single date, so this is the closest
  // single-day stand-in, same spirit as "Today".
  const nextSaturdayIso = () => {
    const d = new Date();
    const day = d.getDay(); // 0=Sun..6=Sat
    d.setDate(d.getDate() + ((6 - day + 7) % 7));
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  // Maps a Smart-for-you chip's `field` to the actual active array/value + toggle
  // already wired up above — chips never hold their own state, only reflect and
  // write into these same canonical fields.
  const fieldMap = {
    mealTime: { active: activeMealTimes, toggle: toggleMealTime },
    placeType: { active: activePlaceTypes, toggle: togglePlaceType },
    features: { active: activeFeatures, toggle: toggleFeature },
    fulfilment: { active: activeFulfilment, toggle: toggleFulfilment },
    productTags: { active: activeProductTags, toggle: toggleProductTag },
    storeType: { active: activeStoreType, toggle: toggleStoreType },
    suitableFor: { active: activeSuitableFor, toggle: toggleSuitableFor },
    indoorOutdoor: { active: activeIndoorOutdoor, toggle: toggleIndoorOutdoor },
    serviceLocation: { active: activeServiceLocation, toggle: toggleServiceLocation },
  };

  const isSmartChipActive = (chip) => {
    if (chip.field === "lcBenefit") return !!lcBenefit;
    if (chip.field === "visitDateToday") return visitDate === todayIso();
    if (chip.field === "visitDateWeekend") return visitDate === nextSaturdayIso();
    return fieldMap[chip.field]?.active.includes(chip.value) ?? false;
  };

  const handleSmartChipClick = (chip) => {
    if (chip.field === "lcBenefit") { setLcBenefit((v) => !v); return; }
    if (chip.field === "visitDateToday") {
      setVisitDate((d) => (d === todayIso() ? null : todayIso()));
      setVisitTime(null);
      return;
    }
    if (chip.field === "visitDateWeekend") {
      setVisitDate((d) => (d === nextSaturdayIso() ? null : nextSaturdayIso()));
      setVisitTime(null);
      return;
    }
    fieldMap[chip.field]?.toggle(chip.value);
  };

  const handleCancel = onCancel ?? onClose;

  if (subflow) {
    return (
      <div className="fm-overlay" onClick={handleCancel}>
        <div className="fm-sheet" onClick={(e) => e.stopPropagation()}>
          {subflow === "sort" && (
            <SortSubflow
              sortBy={sortBy}
              setSortBy={setSortBy}
              userCoords={userCoords}
              locatingUser={locatingUser}
              t={t}
              onBack={closeSubflow}
            />
          )}
          {subflow === "datetime" && (
            <DateTimeSubflow
              visitDate={visitDate}
              setVisitDate={setVisitDate}
              visitTime={visitTime}
              setVisitTime={setVisitTime}
              locale={locale}
              t={t}
              onBack={closeSubflow}
              onDone={closeSubflow}
            />
          )}
          {subflow?.type === "more" && (
            <MoreSubflow
              title={subflow.title}
              options={subflow.options}
              activeKeys={subflow.activeKeys}
              onToggle={subflow.toggle}
              locale={locale}
              onBack={closeSubflow}
              onDone={closeSubflow}
              doneLabel={t("filters_modal.done_count", "{count} selected · Done").replace("{count}", subflow.activeKeys.length)}
              searchPlaceholder={t("filters_modal.search_placeholder", "Search")}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fm-overlay" onClick={handleCancel}>
      <div className="fm-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="fm-header">
          <div className="fm-header-title-row">
            <h2 className="fm-title">{t("filters_modal.title", "Filters")}</h2>
            {activeCount > 0 && <span className="fm-active-badge">{activeCount} {t("filters_modal.active_label", "active")}</span>}
          </div>
          <div className="fm-header-actions">
            {activeCount > 0 && (
              <button type="button" className="fm-clear-all" onClick={onReset}>
                {t("filters_modal.clear_all", "Clear all")}
              </button>
            )}
            <button type="button" className="fm-close-btn" aria-label="Close" onClick={handleCancel}>
              <X size={20} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Quick preset tabs */}
        <div className="fm-preset-tabs">
          <button type="button" className={`fm-preset-tab${!openNow && sortBy !== "rating" ? " fm-preset-tab--active" : ""}`} onClick={() => {}}>
            {t("filters_modal.tab_all", "All filters")}
          </button>
          <button type="button" className={`fm-preset-tab${openNow ? " fm-preset-tab--active" : ""}`} onClick={() => setOpenNow((v) => !v)}>
            {t("filters.open_now_label", "Open now")}
          </button>
          <button type="button" className={`fm-preset-tab${lcBenefit ? " fm-preset-tab--active" : ""}`} onClick={() => setLcBenefit((v) => !v)}>
            {t("filters.lc_benefit_label", "LC Benefit")}
          </button>
          <button type="button" className={`fm-preset-tab${sortBy === "rating" ? " fm-preset-tab--active" : ""}`} onClick={() => setSortBy(sortBy === "rating" ? "recommended" : "rating")}>
            {t("filters_modal.tab_top_rated", "Top rated")}
          </button>
        </div>

        <div className="fm-body">
          {locationSummary && (
            <section className="fm-section fm-location-section">
              <h3 className="fm-section-title">{t("filters_modal.location_title", "Location")}</h3>
              <div className="fm-location-row">
                <MapPin size={16} strokeWidth={2} color="var(--lc-gold-bright)" />
                <span className="fm-location-value">{locationSummary}</span>
              </div>
              {onUseCurrentLocation && (
                <button type="button" className="fm-location-nearby-link" onClick={onUseCurrentLocation}>
                  <Navigation size={13} strokeWidth={2} />
                  {t("filters_modal.use_current_location", "Use current location")}
                </button>
              )}
            </section>
          )}

          {mainCategories && mainCategories.length > 0 && (
            <section className="fm-section fm-category-section">
              <h3 className="fm-section-title">{t("filters_modal.category_title", "Category")}</h3>
              <div className="fm-category-row">
                {mainCategories.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    className={`fm-category-chip${mainCategory === cat.key ? " fm-category-chip--active" : ""}`}
                    onClick={() => onSelectCategory(cat.key)}
                  >
                    <cat.icon size={18} strokeWidth={1.75} />
                    <span>{t(`action_chips.${cat.key}`, localeText(cat.label, locale))}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* "Smart for you" — per-category shortcuts into the canonical fields below,
              never their own hidden state (see SMART_CHIPS_BY_CATEGORY's own comment). */}
          {(() => {
            const smartChips = isEatDrinkCategory
              ? SMART_CHIPS_BY_CATEGORY.eatDrink
              : isGroceriesCategory
                ? SMART_CHIPS_BY_CATEGORY.groceries
                : isExperiencesCategory
                  ? SMART_CHIPS_BY_CATEGORY.experiences
                  : isServicesCategory
                    ? SMART_CHIPS_BY_CATEGORY.services
                    : null;
            if (!smartChips) return null;
            return (
              <section className="fm-section fm-smart-section">
                <h3 className="fm-section-title">{t("filters_modal.smart_title", "Smart for you")}</h3>
                <div className="fm-smart-row">
                  {smartChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      className={`fm-smart-chip${isSmartChipActive(chip) ? " fm-smart-chip--active" : ""}`}
                      onClick={() => handleSmartChipClick(chip)}
                    >
                      <chip.icon size={20} strokeWidth={1.75} />
                      <span>{t(`filters_modal.smart_${chip.key}`, localeText(chip.label, locale))}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })()}

          {/* "Type" subcategory chips — admin-managed category_labels, generic across
              every category (not just Eat & Drink), so it's shown whenever the active
              category actually has any available options. */}
          {availableSubcategories.length > 0 && (
            <section className="fm-section">
              <p className="fm-section-label">{t("filters_modal.type_label", "Type")}</p>
              <div className="fm-chip-row">
                {availableSubcategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`fm-chip${activeCategories.includes(cat) ? " fm-chip--active" : ""}`}
                    onClick={() => toggleCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </section>
          )}

          {isEatDrinkCategory && (
            <>
              <section className="fm-section">
                <h3 className="fm-section-title">{t("filters_modal.looking_for_title", "What are you looking for?")}</h3>

                <p className="fm-section-label">{t("filters_modal.place_type_label", "Place type")}</p>
                <ChipRow
                  options={PLACE_TYPE_OPTIONS}
                  activeKeys={activePlaceTypes}
                  onToggle={togglePlaceType}
                  locale={locale}
                  moreLabel={t("filters_modal.more_label", "More")}
                  onMore={() => openMore(t("filters_modal.place_type_label", "Place type"), PLACE_TYPE_OPTIONS, activePlaceTypes, togglePlaceType)}
                />

                <p className="fm-section-label">{t("filters_modal.cuisine_label", "Cuisine")}</p>
                <ChipRow
                  options={CUISINE_OPTIONS}
                  activeKeys={activeCuisines}
                  onToggle={toggleCuisine}
                  locale={locale}
                  moreLabel={t("filters_modal.more_label", "More")}
                  onMore={() => openMore(t("filters_modal.more_cuisines_title", "More cuisines"), CUISINE_OPTIONS, activeCuisines, toggleCuisine)}
                />

                <p className="fm-section-label">{t("filters_modal.meal_time_label", "Meal time")}</p>
                <ChipRow
                  options={MEAL_TIME_OPTIONS}
                  activeKeys={activeMealTimes}
                  onToggle={toggleMealTime}
                  locale={locale}
                  moreLabel={t("filters_modal.more_label", "More")}
                  initialVisible={5}
                  onMore={() => openMore(t("filters_modal.meal_time_label", "Meal time"), MEAL_TIME_OPTIONS, activeMealTimes, toggleMealTime)}
                />
              </section>

              <section className="fm-section">
                <div className="fm-section-head-row">
                  <h3 className="fm-section-title">{t("filters_modal.dietary_title", "Dietary & allergens")}</h3>
                  {preferenceDietaryTags.length > 0 && (
                    <button
                      type="button"
                      className={`fm-pref-toggle${usingPreferenceDietary ? " fm-pref-toggle--on" : ""}`}
                      onClick={() => (usingPreferenceDietary ? onClearPreferenceDietary() : onApplyPreferenceDietary())}
                    >
                      <span className="fm-pref-toggle-track">
                        <span className="fm-pref-toggle-thumb" />
                      </span>
                      {t("filters_modal.use_my_preferences", "Use my preferences")}
                    </button>
                  )}
                </div>
                <ChipRow
                  options={DIETARY_TAG_OPTIONS}
                  activeKeys={activeDietary}
                  onToggle={toggleDietary}
                  locale={locale}
                  moreLabel={t("filters_modal.more_label", "More")}
                  initialVisible={4}
                  onMore={() => openMore(t("filters_modal.dietary_title", "Dietary & allergens"), DIETARY_TAG_OPTIONS, activeDietary, toggleDietary)}
                />
              </section>
            </>
          )}

          {isGroceriesCategory && (
            <section className="fm-section">
              <h3 className="fm-section-title">{t("filters_modal.looking_for_title", "What are you looking for?")}</h3>

              <p className="fm-section-label">{t("filters_modal.store_type_label", "Store type")}</p>
              <ChipRow
                options={STORE_TYPE_OPTIONS}
                activeKeys={activeStoreType}
                onToggle={toggleStoreType}
                locale={locale}
                moreLabel={t("filters_modal.more_label", "More")}
                onMore={() => openMore(t("filters_modal.store_type_label", "Store type"), STORE_TYPE_OPTIONS, activeStoreType, toggleStoreType)}
              />

              <p className="fm-section-label">{t("filters_modal.product_tags_label", "Products")}</p>
              <ChipRow
                options={PRODUCT_TAG_OPTIONS}
                activeKeys={activeProductTags}
                onToggle={toggleProductTag}
                locale={locale}
                moreLabel={t("filters_modal.more_label", "More")}
                onMore={() => openMore(t("filters_modal.product_tags_label", "Products"), PRODUCT_TAG_OPTIONS, activeProductTags, toggleProductTag)}
              />
            </section>
          )}

          {isExperiencesCategory && (
            <section className="fm-section">
              <h3 className="fm-section-title">{t("filters_modal.looking_for_title", "What are you looking for?")}</h3>

              <p className="fm-section-label">{t("filters_modal.experience_type_label", "Type")}</p>
              <ChipRow
                options={EXPERIENCE_TYPE_OPTIONS}
                activeKeys={activeExperienceType}
                onToggle={toggleExperienceType}
                locale={locale}
                moreLabel={t("filters_modal.more_label", "More")}
                onMore={() => openMore(t("filters_modal.experience_type_label", "Type"), EXPERIENCE_TYPE_OPTIONS, activeExperienceType, toggleExperienceType)}
              />

              <p className="fm-section-label">{t("filters_modal.suitable_for_label", "Suitable for")}</p>
              <ChipRow
                options={SUITABLE_FOR_OPTIONS}
                activeKeys={activeSuitableFor}
                onToggle={toggleSuitableFor}
                locale={locale}
                moreLabel={t("filters_modal.more_label", "More")}
                onMore={() => openMore(t("filters_modal.suitable_for_label", "Suitable for"), SUITABLE_FOR_OPTIONS, activeSuitableFor, toggleSuitableFor)}
              />

              <p className="fm-section-label">{t("filters_modal.indoor_outdoor_label", "Indoor / outdoor")}</p>
              <div className="fm-chip-row">
                {INDOOR_OUTDOOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`fm-chip${activeIndoorOutdoor.includes(opt.key) ? " fm-chip--active" : ""}`}
                    onClick={() => toggleIndoorOutdoor(opt.key)}
                  >
                    {localeText(opt.label, locale)}
                  </button>
                ))}
              </div>
              <p className="fm-when-hint">
                {t(
                  "filters_modal.booking_hint",
                  "Choose date & time below checks availability only — not a confirmed booking.",
                )}
              </p>
            </section>
          )}

          {isServicesCategory && (
            <section className="fm-section">
              <h3 className="fm-section-title">{t("filters_modal.looking_for_title", "What are you looking for?")}</h3>

              <p className="fm-section-label">{t("filters_modal.service_location_label", "Where")}</p>
              <div className="fm-chip-row">
                {SERVICE_LOCATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`fm-chip${activeServiceLocation.includes(opt.key) ? " fm-chip--active" : ""}`}
                    onClick={() => toggleServiceLocation(opt.key)}
                  >
                    {localeText(opt.label, locale)}
                  </button>
                ))}
              </div>
            </section>
          )}

          {showFulfilment && (
            <section className="fm-section">
              <h3 className="fm-section-title">{t("filters_modal.fulfilment_title", "How do you want it?")}</h3>
              <div className="fm-chip-row">
                {fulfilmentTypes.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className={`fm-chip${activeFulfilment.includes(option.key) ? " fm-chip--active" : ""}`}
                    onClick={() => toggleFulfilment(option.key)}
                  >
                    {localeText(option.label, locale)}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Features — cross-category (brief: "features" applies regardless of the
              active category, e.g. terrace/parking/wheelchair access). */}
          <section className="fm-section">
            <h3 className="fm-section-title">{t("filters_modal.features_title", "Features")}</h3>
            <ChipRow
              options={FEATURES_OPTIONS}
              activeKeys={activeFeatures}
              onToggle={toggleFeature}
              locale={locale}
              moreLabel={t("filters_modal.more_label", "More")}
              onMore={() => openMore(t("filters_modal.features_title", "Features"), FEATURES_OPTIONS, activeFeatures, toggleFeature)}
            />
          </section>

          <section className="fm-section">
            <h3 className="fm-section-title">{t("filters_modal.when_title", "When?")}</h3>
            <div className="fm-chip-row">
              <button
                type="button"
                className={`fm-chip${whenValue === "open_now" ? " fm-chip--active" : ""}`}
                onClick={() => handleWhenSelect("open_now")}
              >
                {t("filters.open_now_label", "Open now")}
              </button>
              <button
                type="button"
                className={`fm-chip${whenValue === "today" ? " fm-chip--active" : ""}`}
                onClick={() => handleWhenSelect("today")}
              >
                {t("filters_modal.when_today", "Today")}
              </button>
              <button
                type="button"
                className={`fm-chip${whenValue === "choose" ? " fm-chip--active" : ""}`}
                onClick={() => handleWhenSelect("choose")}
              >
                {t("filters_modal.when_choose", "Choose date & time")}
              </button>
            </div>
            {whenValue === "choose" && visitDate && (
              <button type="button" className="fm-location-row fm-datetime-summary" onClick={() => setSubflow("datetime")}>
                <span className="fm-location-value">{visitDate}{visitTime ? ` · ${visitTime}` : ""}</span>
              </button>
            )}
            {visitDate && (
              <p className="fm-when-hint">
                {t("filters_modal.when_hint", "Checks opening hours only — not a confirmed reservation.")}
              </p>
            )}
          </section>

          <section className="fm-section">
            <h3 className="fm-section-title">{distanceSectionTitle ?? t("filters_modal.distance_title", "Distance")}</h3>
            {distanceOrigin && (
              <div className="fm-distance-origin-card">
                <MapPin size={15} strokeWidth={2} color="var(--lc-gold-bright)" />
                <span className="fm-distance-origin-text">
                  <span className="fm-distance-origin-label">{distanceOrigin.label}</span>
                  <span className="fm-distance-origin-value">{distanceOrigin.value}</span>
                </span>
                <Check size={16} strokeWidth={2.5} color="var(--lc-success)" />
              </div>
            )}
            <input
              type="range"
              className="fm-distance-slider"
              min={DISTANCE_SLIDER_STEPS[0]}
              max={DISTANCE_SLIDER_UNLIMITED}
              step={1}
              value={distanceKm ?? DISTANCE_SLIDER_UNLIMITED}
              onChange={(e) => {
                const v = Number(e.target.value);
                onDistanceChange(v >= DISTANCE_SLIDER_UNLIMITED ? null : v);
              }}
            />
            <div className="fm-distance-ticks">
              {DISTANCE_SLIDER_STEPS.map((km) => (
                <span key={km}>{km}km</span>
              ))}
              <span>{t("filters_modal.distance_no_limit", "No limit")}</span>
            </div>
            <p className="fm-distance-value">
              {distanceKm == null
                ? t("filters_modal.distance_no_limit", "No limit")
                : t("filters.distance_chip_label", "Within {km} km").replace("{km}", distanceKm)}
            </p>
            {!userCoords && distanceKm != null && (
              <p className="fm-when-hint">
                {locatingUser
                  ? t("filters.sort_locating", "Locating…")
                  : t("filters_modal.distance_needs_location", "Move the slider to share your location and filter by distance.")}
              </p>
            )}
          </section>

          {/* Sort — its own subflow (UI contract), not the inline chips Locations.js's
              results page still shows separately below the sheet. */}
          <section className="fm-section">
            <h3 className="fm-section-title">{t("filters_modal.sort_title", "Sort by")}</h3>
            <button type="button" className="fm-location-row" onClick={() => setSubflow("sort")}>
              <span className="fm-location-value">
                {{
                  recommended: t("filters.sort_recommended", "Recommended"),
                  nearest: t("filters.sort_nearest", "Nearest"),
                  rating: t("filters.sort_rating", "Highest Rated"),
                  new: t("filters.sort_new", "New"),
                  az: t("filters.sort_az", "A–Z"),
                }[sortBy] ?? t("filters.sort_recommended", "Recommended")}
              </span>
            </button>
          </section>
        </div>

        <div className="fm-footer">
          <button type="button" className="fm-reset-btn" onClick={onReset}>
            {t("filters_modal.reset", "Reset")}
          </button>
          <button type="button" className="fm-show-btn" onClick={onClose}>
            {t("filters_modal.show_places", "Show {count} places").replace("{count}", resultCount)}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FiltersModal;
