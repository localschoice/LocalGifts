'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { payoutsApi, lgPayoutsApi } from '@/services/api';

/**
 * `enabled` — added so `more/payouts/page.js` can skip firing these
 * entirely once it knows (via `src/lib/access.js`) the current role has
 * no 'finance' access at all, rather than firing three requests just to
 * let them 403.
 */
export function usePayoutDetails({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['payouts', 'details'],
    queryFn: () => payoutsApi.getDetails().then((res) => res.data),
    enabled,
  });
}

export function useUpdatePayoutDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => payoutsApi.updateDetails(payload).then((res) => res.data),
    // Also invalidates `['business-session']` — an onboarding business's
    // `onboarding_readiness.payout_complete` lives there, and this same
    // mutation is now shared by both the onboarding Payout-details step and
    // the Settings page (PayoutDetailsForm.jsx), not just the Settings
    // page it originally served. Harmless no-op for an already-live
    // business (nothing reads that cache entry differently there).
    // Real, direct project history (see the onboarding Payout-details
    // step's own past bug fix): `invalidateQueries` without awaiting it
    // only SCHEDULES a refetch — a caller that reads the cache (or
    // navigates somewhere whose own guard reads it) right after
    // `mutateAsync` resolves could still see stale data. Returning the
    // Promise.all here means React Query itself waits for both
    // invalidations before `mutateAsync` resolves, so every caller gets
    // this guarantee for free instead of each having to await it by hand.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['payouts', 'details'] }),
        queryClient.invalidateQueries({ queryKey: ['business-session'] }),
      ]),
  });
}

export function usePayoutSummary({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['payouts', 'summary'],
    queryFn: () => payoutsApi.getSummary().then((res) => res.data),
    enabled,
  });
}

export function usePayoutBatches({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['payouts', 'batches'],
    queryFn: () => payoutsApi.listBatches().then((res) => res.data),
    enabled,
  });
}

// Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts.
export function useLgPayoutSummary({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-payouts', 'summary'],
    queryFn: () => lgPayoutsApi.getSummary().then((res) => res.data),
    enabled,
  });
}

export function useLgPayoutBatches({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-payouts', 'batches'],
    queryFn: () => lgPayoutsApi.listBatches().then((res) => res.data),
    enabled,
  });
}

// LocalGifts 1.0: request a payout (from EUR 50, partial or full). Both change the balance and the batch list, so refresh every lg-payouts query.
export function useRequestLgPayout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (amountCents) => lgPayoutsApi.requestPayout(amountCents).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lg-payouts'] }),
  });
}

export function useCancelLgPayoutRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId) => lgPayoutsApi.cancelRequest(batchId).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lg-payouts'] }),
  });
}

export function useLgUnredeemedGifts({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-payouts', 'unredeemed'],
    queryFn: () => lgPayoutsApi.listUnredeemed().then((res) => res.data),
    enabled,
  });
}

export function useLgFinance(locationId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-payouts', 'finance', locationId],
    queryFn: () => lgPayoutsApi.getFinance(locationId).then((res) => res.data),
    enabled: enabled && !!locationId,
  });
}
