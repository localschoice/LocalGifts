/**
 * Mirrors BACKEND/constants/lgSubscriptions.js — kept in sync by hand, same
 * convention as src/lib/constants/gifts.js.
 */
export const LG_SUBSCRIPTION_PLAN = {
  DAY_ONE: 'day_one',
  REGULAR: 'regular',
};

export const LG_SUBSCRIPTION_PLANS = {
  // Direct user request ("its too long as the other card is then too
  // short") — shortened from "Founding-member rate, locked in only while
  // your subscription stays continuously active." to balance against
  // Regular's one-line note on the compact plan-selection cards
  // (`activation/plan/page.js`); same meaning, no longer a full sentence.
  day_one: { label: 'Day One', priceCents: 9900, note: 'Founding rate, while active' },
  regular: { label: 'Regular', priceCents: 17900, note: 'Standard annual rate.' },
};

export const LG_SUBSCRIPTION_STATUS_LABEL = {
  active: 'Active',
  past_due: 'Payment issue, retrying',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

/**
 * Review #44 - the Launch Partner offer ("Founding Business: EUR 99/year, valid until 21 December 2026"). Client decision
 * (15 Oct 2026): the EUR 99/year offer keeps running AFTER this date. The date stays visible on the page, but it is display
 * only - nothing expires and no sign-up is restricted because of it.
 */
export const LAUNCH_PARTNER_OFFER_END = '2026-12-21';
