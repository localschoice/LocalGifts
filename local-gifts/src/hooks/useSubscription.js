'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { businessApi } from '@/services/api';

const key = ['business', 'subscription'];

/**
 * `subscription` is `null` (not an error) for a business that's never
 * subscribed — see API_DOCS_LG.md §18. `refetchInterval` lets the
 * activation.plan page poll for `access_active` flipping true after a
 * real Mollie payment, without hand-rolling a polling loop.
 *
 * Shared underlying query (same `key`, `queryFn`) with
 * `useLatestSubscriptionAttempt` below — TanStack Query dedupes identical
 * queryKey+queryFn pairs into ONE real network request, so a page using
 * both hooks (activation/plan/page.js) doesn't double-poll
 * `GET /api/business/subscription`.
 */
function useSubscriptionData({ poll = false, enabled = true } = {}) {
  return useQuery({
    queryKey: key,
    queryFn: () => businessApi.getSubscription().then((res) => res.data),
    refetchInterval: poll ? 3000 : false,
    enabled,
  });
}

export function useSubscriptionQuery(opts) {
  const { data, ...rest } = useSubscriptionData(opts);
  return { ...rest, data: data?.subscription };
}

/**
 * Client doc "LG - Review" point 5 — the most recent FIRST-payment
 * subscription attempt (`lg_subscription_attempts`), only populated by the
 * backend while there's no real active subscription yet. This is what lets
 * the plan-selection screen show a real FAILED/EXPIRED/CANCELLED/PENDING
 * status for a first subscribe attempt instead of silently falling back to
 * the plan-selection form — see that table's own migration for the gap.
 */
export function useLatestSubscriptionAttempt(opts) {
  const { data, ...rest } = useSubscriptionData(opts);
  return { ...rest, data: data?.latest_attempt };
}

/** Selected Partners: the business's assigned annual offer (null for Standard / businesses approved before offers existed). */
export function useSubscriptionOffer(opts) {
  const { data, ...rest } = useSubscriptionData(opts);
  return { ...rest, data: data?.offer ?? null };
}

// Accepts a plain plan type, or `{ planType, termsAccepted }` (a Selected Partner offer requires the terms to be accepted).
export function useSelectPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (arg) => {
      const { planType, termsAccepted } = typeof arg === 'object' && arg ? arg : { planType: arg, termsAccepted: false };
      return businessApi.selectPlan(planType, termsAccepted).then((res) => res.data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** "Start again" on an unfinished first payment - drops the open payment so the plan card shows again. */
export function useDiscardPaymentAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => businessApi.discardPaymentAttempt().then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useCancelSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => businessApi.cancelSubscription().then((res) => res.data.subscription),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useInvoices(params) {
  return useQuery({
    queryKey: ['business', 'invoices', params],
    queryFn: () => businessApi.listInvoices(params).then((res) => res.data),
  });
}
