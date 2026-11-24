'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { profileApi } from '@/services/api';

const key = (locationId) => ['business-preferences', locationId];

/** Zaakvoorkeuren (client answer 10): the five groups of business-wide preferences and this location's choice. */
export function useBusinessPreferences(locationId) {
  return useQuery({ queryKey: key(locationId), queryFn: () => profileApi.getPreferences(locationId).then((r) => r.data), enabled: !!locationId });
}

export function useSaveBusinessPreferences(locationId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (keys) => profileApi.savePreferences(locationId, keys).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(key(locationId), data),
  });
}
