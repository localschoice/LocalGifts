'use client';

/**
 * Gift Reveal V10 - the occasions checkout offers (GET /api/lg/occasions): the universal default, ~6 shortcuts and all specific occasions
 * grouped by category. An empty `occasions` list (migration 219 not applied yet) means Personalise falls back to the Give taxonomy list.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useOccasions() {
  return useQuery({
    queryKey: ['lg-occasions'],
    queryFn: () => lgCustomerApi.getOccasions().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}
