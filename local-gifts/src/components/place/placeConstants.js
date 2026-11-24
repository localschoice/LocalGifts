// Shared across the Place Detail tabs — review-doc item 1 premium redesign.

export const GIFT_FILTERS = [
  { value: 'all', labelKey: 'place.gifts.filter.all', label: 'All' },
  { value: 'value', labelKey: 'place.gifts.filter.value', label: 'Value' },
  { value: 'offer', labelKey: 'place.gifts.filter.offer', label: 'Offer' },
];

// Client review 2023-10-26 ("Store Pages — 4 tabs"): Overview / Gifts /
// Reviews / Menu & Prices. Practical + About us folded into Overview (their
// content is unchanged, see PlaceOverviewTab.jsx), and Menu & Prices is now
// a real in-page tab (the old `/place/[id]/menu` route redirects here).
// `icon` is a lucide component name resolved in PlaceTabs.jsx.
export const PLACE_TABS = [
  { value: 'overview', labelKey: 'place.tabs.overview', label: 'Overview', icon: 'Home' },
  { value: 'gifts', labelKey: 'place.tabs.gifts', label: 'Gifts', icon: 'Gift' },
  { value: 'reviews', labelKey: 'place.tabs.reviews', label: 'Reviews', icon: 'Star' },
  { value: 'menu', labelKey: 'place.tabs.menu_prices', label: 'Menu & Prices', icon: 'ClipboardList' },
];

export const PLACE_TAB_VALUES = PLACE_TABS.map((t) => t.value);

export const DAY_LABEL_KEYS = {
  monday: 'place.days.monday',
  tuesday: 'place.days.tuesday',
  wednesday: 'place.days.wednesday',
  thursday: 'place.days.thursday',
  friday: 'place.days.friday',
  saturday: 'place.days.saturday',
  sunday: 'place.days.sunday',
};
