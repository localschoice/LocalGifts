/**
 * constants/lgNotifications.js
 *
 * Notification Preferences (Phase 3, TASK 8). Field names match
 * db/migrations/126_lg_notification_preferences.sql's columns 1:1 — these
 * are the same four toggles the spec's §9 "Notifications & language"
 * screen exposes, plus `review.request` deliberately excluded (receiver-
 * facing, not a merchant preference — see CURRENT_TASK_PROMPT.md).
 */

export const NOTIFICATION_EVENT = {
  SALE_PAID:        'sale_paid',
  GIFT_REDEEMED:    'gift_redeemed',
  DELIVERY_FAILED:  'delivery_failed',
  WEEKLY_SUMMARY:   'weekly_summary',
};

/** The subset of NOTIFICATION_EVENT this task actually wires into a real trigger point — weekly_summary is stored but deliberately not acted on here (a separate follow-up task builds the cron/digest). */
export const WIRED_NOTIFICATION_EVENTS = [
  NOTIFICATION_EVENT.SALE_PAID,
  NOTIFICATION_EVENT.GIFT_REDEEMED,
  NOTIFICATION_EVENT.DELIVERY_FAILED,
];

export const NOTIFICATION_PREFERENCE_FIELDS = Object.values(NOTIFICATION_EVENT);

/** Matches lib/email.js's SUPPORTED_LOCALES — the only two locale values accepted anywhere in this codebase. */
export const SUPPORTED_NOTIFICATION_LOCALES = ['nl', 'en'];

export const DEFAULT_NOTIFICATION_TIMEZONE = 'Europe/Amsterdam';
