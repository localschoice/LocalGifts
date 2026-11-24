'use client';

import { useQuery } from '@tanstack/react-query';
import { businessApi } from '@/services/api';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useBusinessSession } from '@/hooks/useBusinessSession';

/**
 * A3: the saved business and Gift, straight from the server each time the preview opens. Keyed by user and by the session's real status,
 * so a status change refetches, and `gcTime: 0` means one account's draft never stays in the cache for the next one on this browser.
 */
export function useStorePreview() {
  const { session } = useAuth();
  const { data: businessSession } = useBusinessSession();
  return useQuery({
    queryKey: ['store-preview', session?.user?.id, businessSession?.onboarding_status],
    queryFn: () => businessApi.getStorePreview().then((res) => res.data),
    enabled: !!session,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
}
