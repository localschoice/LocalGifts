'use client';

/**
 * Review-doc item 6 ("LG Card") — the "Accept LG Card" per-location
 * setting. Same get/invalidate-on-update shape as useNotificationPreferences.js.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgGiftsApi } from '@/services/api';

const KEY = (locationId) => ['lg-card-settings', locationId];

export function useLgCardSettings(locationId) {
  return useQuery({
    queryKey: KEY(locationId),
    queryFn: () => lgGiftsApi.getCardSettings(locationId).then((res) => res.data),
    enabled: !!locationId,
  });
}

export function useUpdateLgCardSettings(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => lgGiftsApi.updateCardSettings(locationId, payload).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY(locationId) });
    },
  });
}
