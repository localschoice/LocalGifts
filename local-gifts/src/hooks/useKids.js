'use client';

/**
 * LocalGifts for Kids (Phase 0): the Kids status for the selected region, and the approved Kids Gifts.
 * Both read the server every time a region changes (no long cache): Admin switching Kids off must hide it at once.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { selectionIds, selectionParams } from '@/lib/regionSelection';

export function useKidsStatus({ enabled = true } = {}) {
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const { areaId } = selectionIds(referencePoint);
  return useQuery({
    queryKey: ['kids-status', areaId],
    queryFn: () => lgCustomerApi.kidsStatus(areaId ? { area_id: areaId } : {}).then((res) => res.data),
    enabled,
    staleTime: 0,
  });
}

export function useKidsGifts({ enabled = true, limit = 12 } = {}) {
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const params = {
    world: 'kids',
    sort: 'recommended',
    lat: referencePoint?.lat ?? undefined,
    lng: referencePoint?.lng ?? undefined,
    ...selectionParams(referencePoint),
    page: 1,
    limit,
  };
  return useQuery({
    queryKey: ['kids-gifts', params],
    queryFn: ({ signal }) => lgCustomerApi.discoverGifts(params, { signal }).then((res) => res.data),
    enabled,
    staleTime: 0,
  });
}
