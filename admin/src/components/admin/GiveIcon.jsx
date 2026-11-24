"use client";

import {
  Utensils, Ticket, Flower2, ShoppingBag, Wrench, Gift, Heart, Sparkles, Plus, HelpCircle,
  Moon, Wine, Compass, Coffee, Scissors, Palette, Home, Users, User, Baby,
  Gem, Activity, Dumbbell, BookOpen, DoorOpen, Trees, Clock, Calendar, CalendarCheck, Package,
  MapPin, Music, Camera, Sun, Star, Smile, Leaf, Car, Plane, Bike,
} from "lucide-react";

// Same vocabulary as lib/giveIconKeys.js (and the customer app's giveIcons.js).
const ICONS = {
  utensils: Utensils, ticket: Ticket, "flower-2": Flower2, "shopping-bag": ShoppingBag, wrench: Wrench, gift: Gift,
  heart: Heart, sparkles: Sparkles, plus: Plus, "help-circle": HelpCircle,
  moon: Moon, wine: Wine, compass: Compass, coffee: Coffee, scissors: Scissors, palette: Palette, home: Home,
  users: Users, user: User, baby: Baby, gem: Gem, activity: Activity, dumbbell: Dumbbell, "book-open": BookOpen,
  "door-open": DoorOpen, trees: Trees, clock: Clock, calendar: Calendar, "calendar-check": CalendarCheck, package: Package,
  "map-pin": MapPin, music: Music, camera: Camera, sun: Sun, star: Star, smile: Smile, leaf: Leaf, car: Car, plane: Plane, bike: Bike,
};

/** Renders a Give taxonomy icon_key as a lucide icon (a question mark for an unknown/empty key, like the customer app). */
export function GiveIcon({ iconKey, size = 14, className }) {
  const Icon = ICONS[iconKey] ?? HelpCircle;
  return <Icon size={size} className={className} aria-hidden="true" />;
}
