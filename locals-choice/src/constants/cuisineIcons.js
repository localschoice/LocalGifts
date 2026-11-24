import {
  UtensilsCrossed,
  Fish,
  Flame,
  Soup,
  Salad,
  Croissant,
  Sandwich,
  Citrus,
  ChefHat,
  Palmtree,
  Sprout,
  Leaf,
  CircleDashed,
  Ban,
  Utensils,
} from "lucide-react";

// Best-effort icon per cuisine name (keyed lowercase) for the onboarding
// cuisine picker — purely decorative, falls back to a generic fork/knife.
const ICON_BY_NAME = {
  italian: UtensilsCrossed,
  japanese: Fish,
  mexican: Flame,
  asian: Soup,
  mediterranean: Salad,
  french: Croissant,
  american: Sandwich,
  thai: Citrus,
  indian: ChefHat,
  "middle eastern": Sprout,
  surinamese: Palmtree,
  african: Sprout,
  "vegan & vegetarian": Leaf,
  other: CircleDashed,
  "no preference": Ban,
};

export const CUISINE_ICON_FALLBACK = Utensils;

export const getCuisineIcon = (name) =>
  ICON_BY_NAME[String(name ?? "").trim().toLowerCase()] ?? CUISINE_ICON_FALLBACK;
