/**
 * Give 2.0 (R2) - PRESENTATION-ONLY icon fallbacks for the new journey.
 *
 * The taxonomy3 API returns `icon_key: null` for everything for now, and no photography exists for the Wishes (the client
 * mock shows photos). So tiles use a lucide icon chosen purely by goal key / Wish category code / refinement group, with a
 * neutral default. This is display chrome only: it never decides what is shown (the API does), and an unknown key still
 * renders. When the API starts returning `icon_key`/`image_url`, `give3Icon()` honours an `icon_key` that matches
 * GIVE_TAXONOMY_ICONS first, and the tile components render `item.image_url` if present (see Give3Tile).
 */
import { createElement } from 'react';
import { PartyPopper, Trophy, Heart, HandHeart, HeartHandshake, Users, Zap, Clover, Smile, Wine, Utensils, Flower2, Ticket, Gift, Wrench, MapPin, Calendar, Sparkles, Cake, TreePine, Sprout, Globe, Dumbbell, Palette, CreditCard } from 'lucide-react';
import { GIVE_TAXONOMY_ICONS } from '@/lib/giveIcons';

const GOAL_ICONS = { celebrate: PartyPopper, success: Trophy, love: Heart, appreciation: HandHeart, support: Users, boost: Zap, luck: Clover, surprise: Smile, together: Wine };
const WISH_CATEGORY_ICONS = { '0100': Utensils, '0200': Flower2, '0300': Ticket, '0400': Gift, '0500': Wrench };
const GROUP_ICONS = { who: Users, vibe: Heart, interest: Utensils, where: MapPin, planning: Calendar, gift_kind: Gift };

// LocalGifts 1.0: the nine Moments and the nine preference chips. Presentation only, chosen by key (the database `icon_key` is not an emoji).
const MOMENT_ICONS = { birthday: Cake, holidays: TreePine, celebrate: PartyPopper, love: Heart, thank_you: HandHeart, support: HeartHandshake, new_beginning: Sprout, just_because: Gift, for_myself: Sparkles };
const PREFERENCE_ICONS = { all: Globe, food: Utensils, relax: Flower2, experience: Ticket, physical: Gift, together: Wine, sport: Dumbbell, creative: Palette, value: CreditCard };

// Colours per Moment / chip (full Tailwind class names so they are generated): a soft tinted circle behind a saturated icon.
const MOMENT_TONES = {
  birthday: { bg: 'bg-pink-100', text: 'text-pink-600' },
  holidays: { bg: 'bg-emerald-100', text: 'text-emerald-600' },
  celebrate: { bg: 'bg-amber-100', text: 'text-amber-600' },
  love: { bg: 'bg-rose-100', text: 'text-rose-600' },
  thank_you: { bg: 'bg-orange-100', text: 'text-orange-600' },
  support: { bg: 'bg-violet-100', text: 'text-violet-600' },
  new_beginning: { bg: 'bg-lime-100', text: 'text-lime-700' },
  just_because: { bg: 'bg-sky-100', text: 'text-sky-600' },
  for_myself: { bg: 'bg-fuchsia-100', text: 'text-fuchsia-600' },
};
const PREFERENCE_TONES = {
  all: { bg: 'bg-sky-100', text: 'text-sky-600' }, food: { bg: 'bg-orange-100', text: 'text-orange-600' }, relax: { bg: 'bg-teal-100', text: 'text-teal-600' },
  experience: { bg: 'bg-violet-100', text: 'text-violet-600' }, physical: { bg: 'bg-rose-100', text: 'text-rose-600' }, together: { bg: 'bg-pink-100', text: 'text-pink-600' },
  sport: { bg: 'bg-emerald-100', text: 'text-emerald-600' }, creative: { bg: 'bg-amber-100', text: 'text-amber-600' }, value: { bg: 'bg-indigo-100', text: 'text-indigo-600' },
};
const NEUTRAL_TONE = { bg: 'bg-muted', text: 'text-navy/70' };

const pick = (iconKey, fallback) => (iconKey && GIVE_TAXONOMY_ICONS[iconKey]) || fallback || Sparkles;

export const give3GoalIcon = (goal) => pick(goal?.icon_key, GOAL_ICONS[goal?.key]);
export const give3WishIcon = (wish) => pick(wish?.icon_key, WISH_CATEGORY_ICONS[wish?.category_code]);
export const give3MomentIcon = (moment) => pick(moment?.icon_key, MOMENT_ICONS[moment?.key]);
export const give3PreferenceIcon = (pref) => pick(pref?.icon_key, PREFERENCE_ICONS[pref?.key]);
export const give3MomentTone = (moment) => MOMENT_TONES[moment?.key] ?? NEUTRAL_TONE;
export const give3PreferenceTone = (pref) => PREFERENCE_TONES[pref?.key] ?? NEUTRAL_TONE;
export const give3GroupIcon = (groupKey) => GROUP_ICONS[groupKey] ?? Sparkles;

/** Render helper (avoids resolving a component inside render, per the repo's react-hooks lint rules). */
export function Give3Icon({ icon, ...props }) {
  return createElement(icon, props);
}
