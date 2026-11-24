'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — React Query hooks for the calendar
 * list (guest-viewable), personal dates CRUD, holiday preferences, and
 * reminder settings (all three require a real account).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';

export function useCalendarQuery() {
  return useQuery({
    queryKey: ['gift-calendar'],
    queryFn: () => lgCustomerApi.getCalendar().then((res) => res.data),
    staleTime: 60_000,
  });
}

/**
 * Direct user request ("an actual calendar like Google Calendar") — every
 * occurrence within one whole month, for the grid view.
 * @param {string} month - "YYYY-MM"
 */
export function useCalendarMonthQuery(month) {
  return useQuery({
    queryKey: ['gift-calendar', 'month', month],
    queryFn: () => lgCustomerApi.getCalendar(month).then((res) => res.data),
    staleTime: 60_000,
  });
}

export function usePersonalDatesQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['gift-calendar', 'personal-dates'],
    queryFn: () => lgCustomerApi.listPersonalDates().then((res) => res.data.dates),
    enabled: !!session,
  });
}

function useInvalidateCalendar() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['gift-calendar'] });
  };
}

export function useCreatePersonalDate() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (body) => lgCustomerApi.createPersonalDate(body).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useUpdatePersonalDate() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ dateId, ...body }) => lgCustomerApi.updatePersonalDate(dateId, body).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useDeletePersonalDate() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (dateId) => lgCustomerApi.deletePersonalDate(dateId),
    onSuccess: invalidate,
  });
}

export function useHolidayPreferencesQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['gift-calendar', 'holiday-preferences'],
    queryFn: () => lgCustomerApi.getHolidayPreferences().then((res) => res.data.holidays),
    enabled: !!session,
  });
}

export function useSetHolidayPreference() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ holidayId, enabled }) => lgCustomerApi.setHolidayPreference(holidayId, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gift-calendar', 'holiday-preferences'] });
      invalidate();
    },
  });
}

export function useReminderSettingsQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['gift-calendar', 'reminder-settings'],
    queryFn: () => lgCustomerApi.getReminderSettings().then((res) => res.data),
    enabled: !!session,
  });
}

export function useUpdateReminderSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => lgCustomerApi.updateReminderSettings(body).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-calendar', 'reminder-settings'] }),
  });
}

// ─── LocalGifts 1.0 section 9: people + in-app reminders ────────────────────

export function usePeopleQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['gift-calendar', 'people'],
    queryFn: () => lgCustomerApi.listPeople().then((res) => res.data.people),
    enabled: !!session,
  });
}

export function useCreatePerson() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (body) => lgCustomerApi.createPerson(body).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useUpdatePerson() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ personId, ...body }) => lgCustomerApi.updatePerson(personId, body).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useDeletePerson() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (personId) => lgCustomerApi.deletePerson(personId),
    onSuccess: invalidate,
  });
}

/** The customer's in-app Gift Calendar reminders (newest first) and how many are unread. */
export function useCalendarRemindersQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['gift-calendar', 'reminders'],
    queryFn: () => lgCustomerApi.listCalendarReminders().then((res) => res.data),
    enabled: !!session,
    refetchInterval: 5 * 60 * 1000,
  });
}

export function useMarkReminderRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => lgCustomerApi.markActivityRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-calendar', 'reminders'] }),
  });
}
