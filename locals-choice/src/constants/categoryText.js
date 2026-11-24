// Fallback title/desc text for the 4 known launch categories, keyed by API slug — used
// only when the CMS has no translation yet for that category's dynamic key. Any category
// slug outside this map (a new one the backend adds later) falls back to the category's
// own API `name` for the title and a generic desc.
// Shared by Home.js (action cards) and the onboarding category-picker step.
const EAT_DRINK_TEXT = {
  title: { en: "Eat & Drink", nl: "Eten & Drinken" },
  desc: {
    en: "Places worth coming back to",
    nl: "Plekken waar je graag terugkomt",
  },
};

export const KNOWN_CATEGORY_TEXT = {
  // "food" and "eat-drink" are both live API slugs for this category depending on
  // environment/seed state (see Locations.js's EAT_DRINK_SLUGS) — keyed under both so
  // this lookup never silently falls back to the generic desc regardless of which is live.
  food: EAT_DRINK_TEXT,
  "eat-drink": EAT_DRINK_TEXT,
  // Direct user bug report (2026-09-17): the real main category was renamed
  // "Groceries" → "Shops" on the admin side — this fallback title is now stale
  // (still shown correctly as "Shops" whenever the CMS or the API's own live
  // `name` covers it, but this exact fallback string is what shows if neither
  // does). Key stays "groceries" (the canonical concept slug, see
  // categorySlugs.js) — only the displayed title text changes.
  groceries: {
    title: { en: "Shops", nl: "Winkels" },
    desc: {
      en: "Favourite places for everyday essentials",
      nl: "Favoriete adressen voor elke dag",
    },
  },
  experiences: {
    title: { en: "Experiences", nl: "Ervaringen" },
    desc: {
      en: "Moments that stay with you",
      nl: "Uitjes die je bijblijven",
    },
  },
  // Same rename situation as groceries above — "Services" → "Services & Care".
  services: {
    title: { en: "Services & Care", nl: "Diensten & Zorg" },
    desc: {
      en: "Professionals who know their craft",
      nl: "Vakmensen die hun vak verstaan",
    },
  },
};

export const GENERIC_CATEGORY_DESC = {
  en: "Discover local places",
  nl: "Ontdek lokale plekken",
};
