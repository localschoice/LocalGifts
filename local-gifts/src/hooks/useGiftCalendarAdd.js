'use client';

/**
 * Gift Calendar v1 (client brief 26 Nov 2026) - the add-occasion sheet's data: the occasion library (the customer's holiday list with next dates,
 * follow state and reminder offsets; same request and cache as the Settings holiday list) and following an annual occasion with its reminders.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { customerApiClient } from '@/services/customerApi';
import { useHolidayPreferencesQuery } from '@/hooks/useGiftCalendar';

/** Every library occasion this customer can add (GET /api/lg/me/calendar/holiday-preferences). */
export const useOccasionLibraryQuery = useHolidayPreferencesQuery;

/** Adding an annual library occasion = following it, with its own reminder offsets ([] = no reminder). */
export function useFollowHoliday() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ holidayId, enabled = true, reminderOffsets }) =>
      customerApiClient.put(`/api/lg/me/calendar/holiday-preferences/${holidayId}`, { enabled, reminder_offsets: reminderOffsets }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-calendar'] }),
  });
}

/** Reminder offsets in days, largest first, as the picker offers them. */
export const REMINDER_OFFSET_OPTIONS = [30, 14, 7, 1, 0];
const TIMING_DAYS = { '1_month': 30, '2_weeks': 14, '1_week': 7, '3_days': 3, same_day: 0 };

/** The offsets an occasion is reminded on today: its own, else its old single timing, else the customer's default (1 week). */
export function offsetsOf(item, defaultTiming) {
  if (Array.isArray(item?.reminder_offsets)) return [...item.reminder_offsets].sort((a, b) => b - a);
  const timing = item?.reminder_timing ?? defaultTiming ?? '1_week';
  return [TIMING_DAYS[timing] ?? 7];
}
