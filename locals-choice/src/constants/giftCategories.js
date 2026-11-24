/**
 * constants/lgCategories.js
 *
 * Frontend-only display metadata (label, icon) for the four Localgifts
 * Discover categories. Mirrors the enum in BACKEND/constants/localgifts.js —
 * keep the four keys in sync with GIFT_CATEGORIES there.
 */
import { ShoppingBag, UtensilsCrossed, Sparkles, Wrench } from "lucide-react";

export const LG_CATEGORIES = [
  { value: "groceries", label: "Groceries", icon: ShoppingBag },
  { value: "eat_drink", label: "Eat & Drink", icon: UtensilsCrossed },
  { value: "experiences", label: "Experiences", icon: Sparkles },
  { value: "services", label: "Services", icon: Wrench },
];

export function lgCategoryLabel(category) {
  return LG_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

export function lgCategoryIcon(category) {
  return LG_CATEGORIES.find((c) => c.value === category)?.icon ?? Sparkles;
}

// brief §9 — the second review rating's label changes by the gift's category.
export const LG_REVIEW_CATEGORY_LABEL = {
  groceries: "Product quality",
  eat_drink: "Taste/execution",
  experiences: "Execution/experience",
  services: "Execution/result",
};
