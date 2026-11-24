/**
 * Shared icon_key → lucide component registry for Give's taxonomy
 * (Categories, Occasions, and Wishes).
 */
import { createElement } from 'react';
import {
  Utensils,
  Ticket,
  Flower2,
  ShoppingBag,
  Wrench,
  Gift,
  Heart,
  Sparkles,
  Plus,
  HelpCircle,
  Store,
  Moon,
  Wine,
  Compass,
  Coffee,
  Scissors,
  Palette,
  Home,
  Users,
  User,
  Baby,
  Gem,
  Activity,
  Dumbbell,
  BookOpen,
  DoorOpen,
  Trees,
  Clock,
  Calendar,
  CalendarCheck,
  Package,
  MapPin,
  Music,
  Camera,
  Sun,
  Star,
  Smile,
  Leaf,
  Car,
  Plane,
  Bike,
} from 'lucide-react';

export const GIVE_TAXONOMY_ICONS = {
  // Categories
  store: Store,
  shops: ShoppingBag,
  'shopping-bag': ShoppingBag,
  utensils: Utensils,
  eat_drink: Utensils,
  ticket: Ticket,
  experiences: Ticket,
  'flower-2': Flower2,
  wrench: Wrench,
  services: Wrench,
  services_care: Sparkles,
  // Occasions
  gift: Gift,
  heart: Heart,
  sparkles: Sparkles,
  plus: Plus,
  'help-circle': HelpCircle,
  // Wishes + attributes (Review #12 / #20) — the same vocabulary the Admin
  // icon picker offers (admin/src/lib/giveIconKeys.js), kept in sync by hand.
  moon: Moon,
  wine: Wine,
  compass: Compass,
  coffee: Coffee,
  scissors: Scissors,
  palette: Palette,
  home: Home,
  users: Users,
  user: User,
  baby: Baby,
  gem: Gem,
  activity: Activity,
  dumbbell: Dumbbell,
  'book-open': BookOpen,
  'door-open': DoorOpen,
  trees: Trees,
  clock: Clock,
  calendar: Calendar,
  'calendar-check': CalendarCheck,
  package: Package,
  'map-pin': MapPin,
  music: Music,
  camera: Camera,
  sun: Sun,
  star: Star,
  smile: Smile,
  leaf: Leaf,
  car: Car,
  plane: Plane,
  bike: Bike,
};

/** Falls back to HelpCircle for an unrecognized/missing icon_key — never renders nothing. */
export function giveTaxonomyIcon(iconKey) {
  return GIVE_TAXONOMY_ICONS[iconKey] ?? HelpCircle;
}

/** 10 curated wish icons for the Give flow */
export const GIVE_WISH_ICONS = {
  switch_off: Moon,
  quality_time: Wine,
  evening_taken_care_of: Utensils,
  treat_themselves: Gift,
  something_different: Compass,
  moment_to_self: Coffee,
  fresh_look: Scissors,
  job_sorted: Wrench,
  hobby: Palette,
  home_nicer: Home,
};

// Review #12 — a wish's icon is Admin-managed (`icon_key`); the curated map
// above is only the fallback for a wish that has none.
export function giveWishIcon(wishKey, iconKey) {
  return (iconKey && GIVE_TAXONOMY_ICONS[iconKey]) || GIVE_WISH_ICONS[wishKey] || Sparkles;
}

/**
 * Render helpers — a taxonomy/wish icon as an element, so a caller can show
 * one without resolving a component inside its own render (lint:
 * react-hooks/static-components).
 */
export function GiveTaxonomyIcon({ iconKey, ...props }) {
  return createElement(giveTaxonomyIcon(iconKey), props);
}

export function GiveWishIcon({ wishKey, iconKey, ...props }) {
  return createElement(giveWishIcon(wishKey, iconKey), props);
}
