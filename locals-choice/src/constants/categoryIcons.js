import { Utensils, ShoppingBag, Gem, User, Store, LayoutGrid } from "lucide-react";

// Maps a category's API slug (GET /api/categories) to an icon + accent color.
// The 4 known launch categories keep their existing icon/color; any category
// the backend adds later (slug not in this map) falls back to a generic
// Store icon / gold accent instead of breaking or going unstyled.
// "food" and "eat-drink" are both live API slugs for Eat & Drink depending on
// environment/seed state (see Locations.js's EAT_DRINK_SLUGS) — keyed under both.
const ICON_BY_SLUG = {
  all: LayoutGrid,
  food: Utensils,
  "eat-drink": Utensils,
  groceries: ShoppingBag,
  experiences: Gem,
  services: User,
};

const COLOR_BY_SLUG = {
  all: "gold",
  food: "orange",
  "eat-drink": "orange",
  groceries: "green",
  experiences: "purple",
  services: "blue",
};

export const CATEGORY_ICON_FALLBACK = Store;
export const CATEGORY_COLOR_FALLBACK = "gold";

export const getCategoryIcon = (slug) => ICON_BY_SLUG[slug] ?? CATEGORY_ICON_FALLBACK;
export const getCategoryColor = (slug) => COLOR_BY_SLUG[slug] ?? CATEGORY_COLOR_FALLBACK;

// Fixed display order for the known launch categories: Food & Drink, then
// Groceries, then (any other categories the API adds), then Experiences,
// then Services last. Slugs not in this map keep their relative API order,
// slotted between Groceries and Experiences.
const CATEGORY_SORT_RANK = {
  all: -1,
  food: 0,
  "eat-drink": 0,
  groceries: 1,
  experiences: 3,
  services: 4,
};
const CATEGORY_SORT_DEFAULT_RANK = 2;

export const compareCategoriesBySlug = (slugA, slugB) =>
  (CATEGORY_SORT_RANK[slugA] ?? CATEGORY_SORT_DEFAULT_RANK) -
  (CATEGORY_SORT_RANK[slugB] ?? CATEGORY_SORT_DEFAULT_RANK);
