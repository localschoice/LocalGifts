import React, { useState, useEffect } from "react";
import "../styles/LocalDiscoverySection.css";
import { useLocale } from "../context/LocaleContext";
import { useLocationContext } from "../context/LocationContext";
import { useCmsPage } from "../hooks/useCms";
import { useCategories } from "../hooks/useCategories";
import { getCategoryIcon, getCategoryColor, compareCategoriesBySlug } from "../constants/categoryIcons";
import { canonicalCategorySlug } from "../constants/categorySlugs";
import LocationDiscoveryFilters from "./LocationDiscoveryFilters";
import { ChevronRight, Check, Bike, ShoppingBag, UtensilsCrossed } from "lucide-react";

// ── Discover flow: category + contextual fulfilment choice ──────────
// Per the Discover Flow dev brief: the fulfilment ("context choice") block is not a
// fixed step — it only expands below the categories for Groceries and Eat & Drink
// (API slugs "groceries" and "food"/"eat-drink" — see the note on FULFILMENT_BY_CATEGORY),
// offering a subset of Delivery / Pickup / Dine in. Experiences and Services never show it
// and their CTA activates on category selection alone.
//
// Copy (title/desc) differs per category per the LC Home review doc — "Pickup" for
// Groceries reads "Order and collect at the location" while for Eat & Drink it reads
// "Order and collect it yourself", so options are keyed by category rather than shared.
const FULFILMENT_OPTIONS_BY_CATEGORY = {
  groceries: [
    {
      key: "delivery",
      icon: Bike,
      title: { en: "Delivery", nl: "Bezorging" },
      desc: { en: "Delivered to your address", nl: "Bezorgd op jouw adres" },
    },
    {
      key: "pickup",
      icon: ShoppingBag,
      title: { en: "Pickup", nl: "Afhalen" },
      desc: {
        en: "Order and collect at the location",
        nl: "Bestellen en ophalen bij de locatie",
      },
    },
  ],
  eatDrink: [
    {
      key: "dine_in",
      icon: UtensilsCrossed,
      title: { en: "On location", nl: "Op locatie" },
      desc: { en: "Eat or drink at the venue", nl: "Eten of drinken bij de zaak" },
    },
    {
      key: "pickup",
      icon: ShoppingBag,
      title: { en: "Pickup", nl: "Afhalen" },
      desc: {
        en: "Order and collect it yourself",
        nl: "Bestellen en zelf ophalen",
      },
    },
    {
      key: "delivery",
      icon: Bike,
      title: { en: "Delivery", nl: "Bezorgen" },
      desc: { en: "Delivered to your address", nl: "Bezorgd op jouw adres" },
    },
  ],
};

// Which category slugs get the contextual fulfilment block, and which shared option
// set (above) they use — categories not listed here (Experiences, Services) get no
// contextual block at all. Both "food" and "eat-drink" are listed since the live API
// slug for Eat & Drink has varied between environments (see categoryText.js's same note).
const FULFILMENT_BY_CATEGORY = {
  groceries: "groceries",
  food: "eatDrink",
  "eat-drink": "eatDrink",
};

// Maps a selected fulfilment option onto Locations.js's Row 2 "fulfil" filter — its
// multi-select fulfilment chips use these exact keys (on_location/pickup/delivery).
const FULFILMENT_TO_LOCATIONS_PARAM = {
  delivery: "delivery",
  pickup: "pickup",
  dine_in: "on_location",
};

// Step 3 title/subtitle differ per category per the LC Home review doc.
const CONTEXT_UI_BY_CATEGORY = {
  groceries: {
    en: {
      title: "How would you like to receive your groceries?",
      subtitle: "Choose what works best for you.",
    },
    nl: {
      title: "Hoe wil je je boodschappen ontvangen?",
      subtitle: "Kies wat het beste bij jou past.",
    },
  },
  eatDrink: {
    en: {
      title: "How would you like to eat or drink?",
      subtitle: "Choose what suits your moment.",
    },
    nl: {
      title: "Hoe wil je eten of drinken?",
      subtitle: "Kies wat past bij jouw moment.",
    },
  },
};

// CTA copy adapts to the selected category — one primary CTA, never a second one.
// Eat & Drink's CTA additionally adapts to the chosen fulfilment method (see
// EAT_DRINK_CTA_BY_FULFILMENT below); Groceries and the other categories don't.
const DISCOVER_CTA_BY_CATEGORY = {
  groceries: { en: "Discover local groceries", nl: "Ontdek lokale boodschappen" },
  food: { en: "Discover local food & drink", nl: "Ontdek eten & drinken" },
  "eat-drink": { en: "Discover local food & drink", nl: "Ontdek eten & drinken" },
  experiences: { en: "Discover experiences", nl: "Ontdek ervaringen" },
  services: { en: "Discover services", nl: "Ontdek diensten" },
};
// Only Pickup/Delivery override the base Eat & Drink CTA — "On location" keeps it.
const EAT_DRINK_CTA_BY_FULFILMENT = {
  pickup: { en: "Discover pickup options", nl: "Ontdek afhaallocaties" },
  delivery: { en: "Discover delivery options", nl: "Ontdek bezorgopties" },
};
const DISCOVER_CTA_DEFAULT = { en: "Discover", nl: "Ontdek" };
const CHOOSE_CATEGORY_CTA = {
  en: "Choose a category",
  nl: "Kies een categorie",
};

// The full "discover local" flow: location filters (use my location / area / city),
// the "What do you want to do locally?" category cards, and the conditional "How would
// you like to get it?" fulfilment step — all three levels as one reusable, self-contained
// section. Used on Home.js (logged-out landing page) and Dashboard.js's Home tab, since
// logged-in members never see Home.js and otherwise wouldn't have access to any of this.
const LocalDiscoverySection = ({ onNavigate }) => {
  const { locale } = useLocale();
  const tHome = useCmsPage("homepage");

  const { data: apiCategories = [] } = useCategories();
  // "What do you want to do locally?" action cards — one per active main category the
  // API returns; icon/color/text come from the CANONICAL concept slug (survives a
  // rename — see categorySlugs.js's own comment), not the live `c.slug` directly.
  // Direct user bug report: "Groceries" renamed to "Shops" and "Services" renamed to
  // "Services & Care" changed their live API slugs (admin.main-categories.service.js
  // regenerates `slug` from `name` on every edit); comparing against the raw slug here
  // silently fell back to a generic icon/desc AND broke FULFILMENT_BY_CATEGORY's lookup
  // below (keyed the same way) — same class of bug as Locations.js's own CATEGORY_ORDER,
  // fixed the same way. `key` is what gets passed onward as `?chip=` into Locations.js,
  // which now also expects this same canonical value, so a category picked here still
  // lands pre-selected there.
  const doActions = apiCategories
    .filter((c) => c.is_active !== false)
    .slice()
    .sort((a, b) => compareCategoriesBySlug(canonicalCategorySlug(a), canonicalCategorySlug(b)))
    .map((c) => {
      const canonicalKey = canonicalCategorySlug(c);
      // Title is always the live admin-set name now, never a hardcoded override —
      // same "read whatever admin has set" fix as Locations.js's own label. No desc
      // is rendered — GET /api/categories has no description field, so there was
      // never a live source for one; it was hardcoded copy with no backing data.
      return {
        key: canonicalKey,
        icon: getCategoryIcon(canonicalKey),
        color: getCategoryColor(canonicalKey),
        title: { en: c.name, nl: c.name_nl || c.name },
        // Real Supabase Storage URL from admin, or null — most subcategories/some
        // main categories have none set yet, so the card falls back to its plain
        // surface color (see .lc-home-action-card--has-image in the stylesheet).
        image: c.image_url || null,
      };
    });

  // Discover flow: category selection + its conditional fulfilment ("context") choice.
  // No category is preselected. Fulfilment only applies to Groceries/Eat & Drink — see
  // FULFILMENT_BY_CATEGORY — and is cleared automatically when it stops applying.
  const [selectedActionKey, setSelectedActionKey] = useState(null);
  const [selectedDineKey, setSelectedDineKey] = useState(null);
  const fulfilmentGroup = FULFILMENT_BY_CATEGORY[selectedActionKey] ?? null;
  const needsFulfilment = fulfilmentGroup !== null;
  const visibleFulfilmentOptions = needsFulfilment
    ? FULFILMENT_OPTIONS_BY_CATEGORY[fulfilmentGroup]
    : [];

  // Switching between Groceries and Eat & Drink retains Delivery/Pickup if already
  // selected; switching to Experiences/Services (or deselecting) clears it entirely.
  useEffect(() => {
    setSelectedDineKey((prev) =>
      prev && visibleFulfilmentOptions.some((o) => o.key === prev) ? prev : null,
    );
  }, [selectedActionKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const contextUiSet = needsFulfilment ? CONTEXT_UI_BY_CATEGORY[fulfilmentGroup] : null;
  const contextUi = contextUiSet ? (contextUiSet[locale] ?? contextUiSet.en) : null;
  const discoverCtaDisabled =
    !selectedActionKey || (needsFulfilment && !selectedDineKey);
  // Eat & Drink's CTA additionally adapts to the chosen fulfilment method (Pickup/
  // Delivery) — every other category (incl. Groceries) always uses its base CTA.
  const eatDrinkCtaOverride =
    fulfilmentGroup === "eatDrink" ? EAT_DRINK_CTA_BY_FULFILMENT[selectedDineKey] : null;
  const discoverCtaLabel = !selectedActionKey
    ? (CHOOSE_CATEGORY_CTA[locale] ?? CHOOSE_CATEGORY_CTA.en)
    : ((eatDrinkCtaOverride ?? DISCOVER_CTA_BY_CATEGORY[selectedActionKey] ??
        DISCOVER_CTA_DEFAULT)[locale] ??
      (eatDrinkCtaOverride ?? DISCOVER_CTA_BY_CATEGORY[selectedActionKey] ?? DISCOVER_CTA_DEFAULT)
        .en);

  // Module A — Area/Place/Nearby/Delivery selection now lives in the shared
  // LocationContext (read here at click time, same as the old selection ref,
  // just sourced from the single instance in Header instead of a page-local
  // LocationDiscoveryFilters copy).
  const { activeCity, useNearest, userCoords, delivery } = useLocationContext();

  // Discover flow step 05: carries category + any relevant fulfilment method over as
  // active filters — category as ?chip=, fulfilment translated into Locations.js's own
  // visit/pickup/delivery params. Fulfilment is only ever set when the category needs it,
  // so it never leaks into the query for Experiences/Services. sort=nearest rides along
  // too, but only once geolocation actually resolved coords for the "Use my current
  // location" filter — a toggle with no coords yet shouldn't silently sort by default order.
  const goToSelectionLocations = () => {
    if (discoverCtaDisabled) return;
    onNavigate("locations");
    const params = new URLSearchParams();
    params.set("chip", selectedActionKey);
    if (activeCity?.name) params.set("cities", activeCity.name);
    // Locations.js's Row 2 reads this as "fulfil" (its own multi-select fulfilment
    // filter) — a single value here becomes a one-item selection there.
    const fulfilParam = needsFulfilment
      ? FULFILMENT_TO_LOCATIONS_PARAM[selectedDineKey]
      : null;
    if (fulfilParam) params.set("fulfil", fulfilParam);
    if (useNearest && userCoords) params.set("sort", "nearest");
    // Delivery stays sticky through to Discover results (brief §5) — Locations.js
    // reads the same shared delivery instance (via context) for the actual
    // address, this flag just says Delivery mode was on when the customer left
    // the header.
    if (delivery.deliveryOn) params.set("delivery", "1");
    window.history.replaceState(null, "", `/locations?${params.toString()}`);
  };

  return (
    <>
      <LocationDiscoveryFilters onNavigate={onNavigate} />

      {/* ── "WHAT DO YOU WANT TO DO" ACTIONS ────── */}
      <section className="lc-home-actions-section">
        <div className="lc-home-actions-header">
          <h2 className="lc-home-actions-title">
            {tHome("actions.title", "What do you want to do locally?")}
          </h2>
          <button
            className="lc-home-actions-viewall"
            type="button"
            onClick={() => onNavigate("locations")}
          >
            <span>{tHome("actions.cta_label", "View all")}</span>
            <ChevronRight size={16} strokeWidth={2} color="var(--lc-gold-bright)" />
          </button>
        </div>
        <div className="lc-home-actions-row">
          {doActions.map(({ key, icon: Icon, color, title, image }) => (
            <button
              key={key}
              className={`lc-home-action-card${selectedActionKey === key ? " lc-home-action-card--selected" : ""}${image ? " lc-home-action-card--has-image" : ""}`}
              type="button"
              style={image ? { "--lc-action-card-bg-image": `url(${image})` } : undefined}
              onClick={() =>
                setSelectedActionKey((prev) => (prev === key ? null : key))
              }
            >
              {selectedActionKey === key && (
                <span className="lc-home-select-check">
                  <Check size={13} strokeWidth={3} />
                </span>
              )}
              <div className={`lc-home-action-icon lc-home-action-icon--${color}`}>
                <Icon size={22} strokeWidth={1.75} />
              </div>
              <div className="lc-home-action-body">
                {/* Title is always the live admin-set category name — GET /api/categories
                    is the single source of truth for it, so it's never routed through a
                    CMS override that can go stale after an admin rename (see this file's
                    earlier comment on the Groceries -> Shops rename bug). */}
                <p className="lc-home-action-title">{title[locale] ?? title.en}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Context choice — conditional step, only for Groceries / Eat & Drink. Copy is
            namespaced by fulfilmentGroup since Groceries and Eat & Drink each have their
            own title/subtitle and per-option wording (e.g. "Pickup" reads differently). */}
        {needsFulfilment && (
          <div className="lc-home-fulfilment-block">
            <p className="lc-home-dine-subtitle lc-home-dine-subtitle--top">
              {tHome(`context.${fulfilmentGroup}_title`, contextUi.title)}
            </p>
            <p className="lc-home-dine-subtitle">
              {tHome(`context.${fulfilmentGroup}_subtitle`, contextUi.subtitle)}
            </p>
            <div
              className="lc-home-dine-row"
              style={{ gridTemplateColumns: `repeat(${visibleFulfilmentOptions.length}, 1fr)` }}
            >
              {visibleFulfilmentOptions.map(({ key, icon: Icon, title, desc }) => {
                const isSelected = selectedDineKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`lc-home-dine-card${isSelected ? " lc-home-dine-card--selected" : ""}`}
                    onClick={() =>
                      setSelectedDineKey((prev) => (prev === key ? null : key))
                    }
                  >
                    {isSelected && (
                      <span className="lc-home-select-check">
                        <Check size={13} strokeWidth={3} />
                      </span>
                    )}
                    <div className="lc-home-dine-icon">
                      <Icon size={38} strokeWidth={1.5} />
                    </div>
                    <p className="lc-home-dine-title">
                      {tHome(`context.${fulfilmentGroup}_${key}_title`, title[locale] ?? title.en)}
                    </p>
                    <p className="lc-home-dine-desc">
                      {tHome(`context.${fulfilmentGroup}_${key}_desc`, desc[locale] ?? desc.en)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* One primary CTA — copy adapts to the selected category, disabled until
            the category (and its fulfilment method, when required) is chosen. */}
        <button
          type="button"
          className="lc-home-dine-continue-btn"
          disabled={discoverCtaDisabled}
          onClick={goToSelectionLocations}
        >
          <span>{discoverCtaLabel}</span>
          <ChevronRight size={18} strokeWidth={2.5} />
        </button>
      </section>
    </>
  );
};

export default LocalDiscoverySection;
