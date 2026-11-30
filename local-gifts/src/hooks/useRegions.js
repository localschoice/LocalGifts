'use client';

import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

/** Every region with its places (GET /api/lg/regions, 30 Nov 2026). Public; changes rarely (Admin switching a region on). */
export function useRegionsQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-regions'],
    queryFn: () => lgCustomerApi.regions().then((res) => res.data?.regions ?? []),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}
