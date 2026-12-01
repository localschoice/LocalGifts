'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { redeemApi } from '@/services/api';

export function useVerifyRedeemPin() {
  return useMutation({
    mutationFn: ({ locationId, pin }) => redeemApi.verifyPin(locationId, pin).then((res) => res.data),
  });
}

export function useCheckGift(locationId, giftIdPublic, authHeaders, enabled) {
  return useQuery({
    queryKey: ['redeem', locationId, 'check', giftIdPublic],
    queryFn: () => redeemApi.checkGift(locationId, giftIdPublic, authHeaders).then((res) => res.data),
    enabled: !!locationId && !!giftIdPublic && enabled,
    retry: false, // a 404 (gift not found) is a real, expected outcome here, not a transient failure to retry
  });
}

export function useRedeemGift(locationId, authHeaders) {
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }) => redeemApi.redeem(locationId, payload, authHeaders, idempotencyKey).then((res) => res.data),
  });
}

export function useRecentRedemptions(locationId, authHeaders, params) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['redeem', locationId, 'recent', params ?? {}],
    queryFn: () => redeemApi.recent(locationId, params, authHeaders).then((res) => res.data),
    enabled: !!locationId,
  });
  return { ...query, refetch: () => queryClient.invalidateQueries({ queryKey: ['redeem', locationId, 'recent'] }) };
}
