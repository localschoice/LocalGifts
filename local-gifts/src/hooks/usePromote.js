'use client';

import { useQuery } from '@tanstack/react-query';
import { promoteApi } from '@/services/api';

export function usePromote(locationId) {
  return useQuery({
    queryKey: ['promote', locationId],
    queryFn: () => promoteApi.get(locationId).then((res) => res.data),
    enabled: !!locationId,
    // Real data (business name + a QR/URL derived only from the location
    // id) — doesn't change on its own between visits.
    staleTime: 5 * 60 * 1000,
  });
}
