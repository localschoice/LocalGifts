// A delivery can be scheduled at most three months ahead (client brief LocalGifts 1.0). The server enforces the same
// rule (BACKEND/constants/localgifts.js isBeyondScheduleHorizon); this only keeps the pickers and form errors in step with it.
export const MAX_SCHEDULE_MONTHS = 3;

/** The last schedulable day as `YYYY-MM-DD` (same UTC-date basis as the pickers' minDate). */
export function maxScheduleDate(now = new Date()) {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() + MAX_SCHEDULE_MONTHS);
  if (limit.getUTCDate() !== now.getUTCDate()) limit.setUTCDate(0); // 30 Nov + 3 months: end of February, not 2 March
  return limit.toISOString().slice(0, 10);
}
