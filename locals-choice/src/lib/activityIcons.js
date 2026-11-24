import {
  Clock, CheckCircle2, ShoppingBag, Coins, User,
  AlertCircle, XCircle, Lock, Bell, Sparkles, MapPin,
} from "lucide-react";

export const ACTIVITY_ICONS = {
  clock: Clock,
  "check-circle": CheckCircle2,
  "shopping-bag": ShoppingBag,
  coins: Coins,
  user: User,
  "alert-circle": AlertCircle,
  "x-circle": XCircle,
  lock: Lock,
  sparkles: Sparkles,
  "map-pin": MapPin,
};

export const DEFAULT_ACTIVITY_ICON = Bell;

export const KNOWN_ACTIVITY_TONES = ["orange", "purple", "blue", "green", "gold", "red", "neutral"];

export const activityToneClass = (tone) =>
  KNOWN_ACTIVITY_TONES.includes(tone) ? tone : "neutral";
