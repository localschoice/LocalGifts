/**
 * lib/calendarReminderOffsets.js
 *
 * Gift Calendar "Herinner mij / Remind me" (client brief 26 Nov 2026): one occasion can be reminded several days before it. Stored as
 * `reminder_offsets int[]` (migration 243) on customer_personal_dates and customer_holiday_preferences:
 *   NULL      = not chosen: the old single `reminder_timing` (an occasion's own, else the customer's default) still applies
 *   []        = "Geen herinnering / No reminder"
 *   [30, 7]   = 30 and 7 days before (0 = on the day)
 * Pure functions, no DB.
 */
import { REMINDER_TIMING_DAYS, DEFAULT_REMINDER_TIMING } from './calendarDates.js';

/** What the picker offers, largest first. */
export const REMINDER_OFFSET_OPTIONS = [30, 14, 7, 1, 0];
/** Also accepted: 3 days, the old "3 dagen van tevoren" timing, so an existing choice survives an edit. */
export const ALLOWED_REMINDER_OFFSETS = [30, 14, 7, 3, 1, 0];

/**
 * Validates and tidies the offsets sent by the app: unique, largest first. `undefined` = not sent (leave as is); `null` = clear (back to the
 * default). Throws { code: 'invalid_reminder_offsets' } for anything else.
 */
export function normalizeReminderOffsets(input) {
  if (input === undefined || input === null) return input;
  if (!Array.isArray(input)) throw Object.assign(new Error('reminder_offsets must be an array of days'), { code: 'invalid_reminder_offsets', status: 400 });
  const out = new Set();
  for (const v of input) {
    const n = Number(v);
    if (!Number.isInteger(n) || !ALLOWED_REMINDER_OFFSETS.includes(n)) {
      throw Object.assign(new Error(`reminder_offsets may only contain ${ALLOWED_REMINDER_OFFSETS.join(', ')}`), { code: 'invalid_reminder_offsets', status: 400 });
    }
    out.add(n);
  }
  return [...out].sort((a, b) => b - a);
}

/** The old single timing a set of offsets maps to, kept in step for code that only knows `reminder_timing` (and before 243 is applied). */
export function legacyTimingForOffsets(offsets) {
  if (!Array.isArray(offsets) || offsets.length === 0) return null;
  const byDays = Object.entries(REMINDER_TIMING_DAYS).sort((a, b) => b[1] - a[1]); // 30, 14, 7, 3, 0
  for (const days of offsets) {
    const exact = byDays.find(([, d]) => d === days);
    if (exact) return exact[0];
  }
  // Only "1 day before": no old timing says that; 3 days before is the nearest one that still comes before the occasion.
  return '3_days';
}

/** The days-before an occasion should be reminded on: its own offsets, else its old single timing, else the customer's default. */
export function effectiveReminderOffsets(item, settings) {
  if (Array.isArray(item?.reminder_offsets)) return item.reminder_offsets;
  const timing = item?.reminder_timing ?? settings?.reminder_timing ?? DEFAULT_REMINDER_TIMING;
  return [REMINDER_TIMING_DAYS[timing] ?? REMINDER_TIMING_DAYS[DEFAULT_REMINDER_TIMING]];
}

/** True when a Supabase error says the migration-243 column is not there yet. */
export const isMissingOffsetsColumn = (error) => !!error && /reminder_offsets/i.test(`${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`);
