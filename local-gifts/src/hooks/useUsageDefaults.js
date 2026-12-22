'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { profileApi } from '@/services/api';

/**
 * Gebruik & Contact V2.6: the business's usage defaults ("Zaakvoorkeuren"), the Home card and the one-time new-Gift shortcut.
 * Every mutation returns the full, fresh state from the server, which replaces the cache (status only changes after server success).
 */
export const usageDefaultsKey = (locationId) => ['usage-defaults', locationId];

export function useUsageDefaults(locationId, { enabled = true } = {}) {
  return useQuery({
    queryKey: usageDefaultsKey(locationId),
    queryFn: () => profileApi.getUsageDefaults(locationId).then((r) => r.data),
    enabled: !!locationId && enabled,
    retry: false,
  });
}

function useUsageMutation(locationId, fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (arg) => fn(arg).then((r) => r.data),
    onSuccess: (data) => { if (data && typeof data === 'object') qc.setQueryData(usageDefaultsKey(locationId), data); },
  });
}

export const useSaveUsageDefaults = (locationId) => useUsageMutation(locationId, (payload) => profileApi.saveUsageDefaults(locationId, payload));
export const useDeferUsageDefaults = (locationId) => useUsageMutation(locationId, () => profileApi.deferUsageDefaults(locationId));
export const useDismissUsageShortcut = (locationId) => useUsageMutation(locationId, () => profileApi.dismissUsageShortcut(locationId));

/** A readable message for a failed defaults save (`u` = usageCopy(locale)). */
export function usageSaveError(err, u) {
  const code = err?.response?.data?.error;
  if (err?.response?.status === 409 || code === 'stale_write') return u('us.stale');
  if (code === 'link_not_https') return u('us.linkHttps');
  if (code === 'usage_methods_required') return u('us.pickOne');
  if (code === 'forbidden') return u('us.readOnly');
  if (code === 'usage_not_in_preferences') return u('us.uitvoeringNote');
  return err?.response?.data?.message || u('us.saveFailed');
}
