'use client';

/**
 * TASK 28 — Given list + single Given-gift detail + the four action
 * mutations (Resend/Correct/Reschedule/Cancel). Same shape as
 * useMyGifts.js's own hooks — list query, detail query, no `live` override
 * here (unlike Use Gift, nothing else changes a Given gift's state on a
 * different device while the sender is looking at it, so no focus-refetch
 * override is needed).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useGivenQuery(tab) {
  return useQuery({
    queryKey: ['given', tab],
    queryFn: () => lgCustomerApi.given().then((res) => res.data),
  });
}

export function useGivenDetailQuery(instanceId) {
  return useQuery({
    queryKey: ['given-detail', instanceId],
    queryFn: () => lgCustomerApi.givenDetail(instanceId).then((res) => res.data),
    enabled: !!instanceId,
  });
}

/**
 * Invalidates both the detail row and every Given list — every action
 * below shares this. Returns the AWAITED promise chain (not fire-and-
 * forget) — `queryClient.invalidateQueries()` itself resolves once the
 * affected active queries have actually refetched, and this needs to be
 * awaited from inside `onSuccess` so `mutateAsync` doesn't resolve (and
 * the calling Sheet doesn't navigate back) until Given Detail's own data
 * is genuinely fresh. This only became visible once the Resend/Reschedule/
 * Cancel sheets started opening as a true overlay on top of an
 * ALREADY-MOUNTED Detail page (the UX fix that replaced a full page
 * navigation) — a fresh page mount used to force a fresh fetch regardless
 * of whether invalidation had finished, silently masking this race.
 */
function useInvalidateGiven(instanceId) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['given-detail', instanceId] }),
      queryClient.invalidateQueries({ queryKey: ['given'] }),
    ]);
  };
}

export function useResendDeliveryMutation(instanceId) {
  const invalidate = useInvalidateGiven(instanceId);
  return useMutation({
    mutationFn: (recipientEmail) => lgCustomerApi.resendDelivery(instanceId, recipientEmail).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useRescheduleMutation(instanceId) {
  const invalidate = useInvalidateGiven(instanceId);
  return useMutation({
    mutationFn: (scheduledAtIso) => lgCustomerApi.rescheduleGift(instanceId, scheduledAtIso).then((res) => res.data),
    onSuccess: invalidate,
  });
}

export function useCancelScheduleMutation(instanceId) {
  const invalidate = useInvalidateGiven(instanceId);
  return useMutation({
    mutationFn: () => lgCustomerApi.cancelSchedule(instanceId).then((res) => res.data),
    onSuccess: invalidate,
  });
}
