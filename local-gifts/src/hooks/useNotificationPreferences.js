'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { notificationPreferencesApi } from '@/services/api';

const KEY = ['notification-preferences'];

export function useNotificationPreferences() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => notificationPreferencesApi.get().then((res) => res.data),
  });
}

export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => notificationPreferencesApi.update(payload).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY });
      // Direct user bug fix — `locale` on `GET /api/business/me` (read by
      // AuthGuard.jsx/OnboardingStatusScreen.jsx and now the whole
      // dashboard's own BusinessLocalizationProvider) is kept in sync with
      // this same `lg_notification_preferences.locale` value by the
      // backend (business.notificationPreferences.service.js's
      // updatePreferences also writes the real canonical `partners.locale`
      // column — Client doc "LG - Review" point 4), but lives under a
      // separate query key — without this, changing the language here
      // never updated the rest of the dashboard until a full reload, even
      // though this page's own preferences view updated immediately.
      queryClient.invalidateQueries({ queryKey: ['business-session'] });
    },
  });
}
