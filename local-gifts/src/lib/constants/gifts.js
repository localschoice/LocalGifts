/**
 * Mirrors BACKEND/constants/localgifts.js's GIFT_TYPE/GIFT_STATUS/
 * GIFT_CATEGORIES — kept in sync by hand (no shared package between
 * BACKEND/ and local-gifts/), not re-derived or guessed.
 */
export const GIFT_TYPE = {
  VALUE: 'value',
  OFFER: 'offer',
};

export const GIFT_TYPES = ['value', 'offer'];

/** `gifts.status` — the three REAL, stored backend values. "Ended" is NOT
 * one of these — see lib/giftStatus.js's doc comment (Finding 1, TASK 11). */
export const GIFT_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  PAUSED: 'paused',
};

// Mirrors BACKEND/constants/localgifts.js:VALUE_GIFT_DENOMINATIONS_CENTS —
// UXUI pack §5/§6: a flexible Value gift (gift.is_flexible_value) lets the
// CUSTOMER pick one of these on Gift Detail, same tiles the merchant
// wizard's own single-tile picker (VOUCHER_TIERS, gifts/create/details/page.js)
// already offers at creation time for a non-flexible Value gift.
// Mirrors BACKEND/constants/localgifts.js:MIN_GIFT_VALIDITY_DAYS: 24 months for Value and Offer. 731 days, because 730 ends a day short
// of 24 months whenever the period holds a leap day.
export const MIN_GIFT_VALIDITY_DAYS = 731;

export const VALUE_GIFT_DENOMINATIONS_CENTS = [1000, 2500, 5000, 7500, 10000];

// Mirrors BACKEND/constants/localgifts.js:LG_SERVICE_FEE_CENTS/LG_VIDEO_FEE_CENTS
// — UXUI pack §9/§11 (Personalisation/Checkout). Display-only here (the
// server computes and returns the real, trusted amounts on the checkout
// intent — these two are only used for the "+ €0.99" label text before the
// server round-trip confirms it, and as a fallback never the source of truth
// for any total shown at Checkout itself).
// Client decision, 22 Oct 2026 (final): Gift Card EUR 1.99 on a gift to someone else, NO service fee, optional video +0.99. A purchase for yourself has no card and no fee.
export const LG_CARD_FEE_CENTS = 199;
export const LG_SERVICE_FEE_CENTS = 0;
export const LG_VIDEO_FEE_CENTS = 99;

export const GIFT_CATEGORIES = ['shops', 'eat_drink', 'experiences', 'services_care', 'groceries', 'services'];

export const GIFT_CATEGORY_LABELS = {
  shops: 'Shops',
  eat_drink: 'Eat & Drink',
  experiences: 'Experiences',
  services_care: 'Services & Care',
  groceries: 'Shops',
  services: 'Services & Care',
};

// Surprise Maker V2 (#33): validity is chosen in months (24 is the standard, the W05 minimum); stored as days like before.
export const VALIDITY_MONTH_OPTIONS = [
  { months: 24, days: 731 },
  { months: 36, days: 1096 },
  { months: 48, days: 1461 },
];
export const monthsForDays = (days) => VALIDITY_MONTH_OPTIONS.find((o) => o.days === Number(days))?.months ?? null;
