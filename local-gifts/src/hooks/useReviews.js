'use client';

import { useQuery } from '@tanstack/react-query';
import { reviewsApi } from '@/services/api';

export function useReviews(locationId, params) {
  return useQuery({
    queryKey: ['reviews', locationId, params ?? {}],
    queryFn: () => reviewsApi.list(locationId, params).then((res) => res.data),
    enabled: !!locationId,
  });
}
