'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgGiftsApi } from '@/services/api';

const keys = {
  list: (locationId) => ['gifts', locationId, 'list'],
  detail: (locationId, giftId) => ['gifts', locationId, 'detail', giftId],
};

export function useGiftsList(locationId) {
  return useQuery({
    queryKey: keys.list(locationId),
    queryFn: () => lgGiftsApi.list(locationId).then((res) => res.data),
    enabled: !!locationId,
  });
}

export function useGift(locationId, giftId) {
  return useQuery({
    queryKey: keys.detail(locationId, giftId),
    queryFn: () => lgGiftsApi.get(locationId, giftId).then((res) => res.data),
    enabled: !!locationId && !!giftId,
  });
}

function useInvalidateGifts(locationId) {
  const queryClient = useQueryClient();
  return (giftId) => {
    queryClient.invalidateQueries({ queryKey: keys.list(locationId) });
    if (giftId) queryClient.invalidateQueries({ queryKey: keys.detail(locationId, giftId) });
  };
}

export function useCreateGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => lgGiftsApi.create(locationId, payload).then((res) => res.data),
    onSuccess: () => {
      invalidate();
      // Direct user bug fix (2026-09-15): a business's first Gift is the
      // thing that flips "Submit for review" from blocked to available —
      // AuthGuard.jsx's own onboarding banner reads this SAME
      // `['business-session']` query key (its 30s staleTime meant the
      // banner could still be showing stale pre-Gift state right after
      // landing back on business home, only correcting itself on the next
      // poll tick or a manual refresh). Invalidating here makes it re-fetch
      // immediately.
      queryClient.invalidateQueries({ queryKey: ['business-session'] });
    },
  });
}

export function useUpdateGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ giftId, payload }) => lgGiftsApi.update(locationId, giftId, payload).then((res) => res.data),
    onSuccess: (data, { giftId }) => {
      invalidate(giftId);
      // This save may have opened or changed a review request.
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}

export function usePublishGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  return useMutation({
    mutationFn: (giftId) => lgGiftsApi.publish(locationId, giftId).then((res) => res.data),
    onSuccess: (data, giftId) => invalidate(giftId),
  });
}

export function usePauseGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  return useMutation({
    mutationFn: (giftId) => lgGiftsApi.pause(locationId, giftId).then((res) => res.data),
    onSuccess: (data, giftId) => invalidate(giftId),
  });
}

export function useDuplicateGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  return useMutation({
    mutationFn: (giftId) => lgGiftsApi.duplicate(locationId, giftId).then((res) => res.data),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteGift(locationId) {
  const invalidate = useInvalidateGifts(locationId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (giftId) => lgGiftsApi.remove(locationId, giftId).then((res) => res.data),
    onSuccess: (data, giftId) => {
      invalidate(giftId);
      // Same reasoning as useCreateGift's own invalidation — deleting a
      // duplicate down to exactly one Gift is what flips `gift_complete`
      // true during onboarding, and AuthGuard/the tracker read this same
      // cached session.
      queryClient.invalidateQueries({ queryKey: ['business-session'] });
    },
  });
}

// ─── Pre-launch QA fix (point 7) — Gift material-change banner ────────────────
// Mirrors useProfile.js's own useProfileChangeRequest/
// useDismissProfileChangeRequest exactly, for the Gift-side gate.

const changeRequestKey = (locationId) => ['gifts', locationId, 'change-request'];

export function useGiftChangeRequest(locationId) {
  return useQuery({
    queryKey: changeRequestKey(locationId),
    queryFn: () => lgGiftsApi.getChangeRequest(locationId).then((res) => res.data),
    enabled: !!locationId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ['pending', 'changes_requested'].includes(status) ? 5000 : false;
    },
  });
}

export function useDismissGiftChangeRequest(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId) => lgGiftsApi.dismissChangeRequest(locationId, requestId).then((res) => res.data),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: changeRequestKey(locationId) });
      const previous = queryClient.getQueryData(changeRequestKey(locationId));
      queryClient.setQueryData(changeRequestKey(locationId), null);
      return { previous };
    },
    onError: (err, requestId, context) => {
      if (context) queryClient.setQueryData(changeRequestKey(locationId), context.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}
