import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { payoutService } from "@/services/payoutService";
import { lgPayoutService } from "@/services/lgPayoutService";

export function usePayoutOverview(params = {}) {
  return useQuery({
    queryKey: keys.payouts.list(params),
    queryFn: () => payoutService.list(params),
  });
}

export function usePayoutDetail(partnerId) {
  return useQuery({
    queryKey: keys.payouts.detail(partnerId),
    queryFn: () => payoutService.getDetail(partnerId),
    enabled: !!partnerId,
  });
}

export function useVerifyPayoutDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (partnerId) => payoutService.verify(partnerId),
    onSuccess: (_, partnerId) => {
      qc.invalidateQueries({ queryKey: keys.payouts.all() });
      qc.invalidateQueries({ queryKey: keys.payouts.detail(partnerId) });
    },
  });
}

export function useCreatePayoutBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (partnerId) => payoutService.createBatch(partnerId),
    onSuccess: (_, partnerId) => {
      qc.invalidateQueries({ queryKey: keys.payouts.all() });
      qc.invalidateQueries({ queryKey: keys.payouts.detail(partnerId) });
    },
  });
}

export function useMarkBatchPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, reference, paid_at }) => payoutService.markPaid(batchId, { reference, paid_at }),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.payouts.all() });
      if (partnerId) qc.invalidateQueries({ queryKey: keys.payouts.detail(partnerId) });
    },
  });
}

export function useCancelBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId }) => payoutService.cancelBatch(batchId),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.payouts.all() });
      if (partnerId) qc.invalidateQueries({ queryKey: keys.payouts.detail(partnerId) });
    },
  });
}

// ─── LocalGifts payouts (point 27, "Complete money flow") ──────────────────
// Mirrors every hook above exactly — separate query-key family
// (keys.lgPayouts) so the two lists/details cache and invalidate
// independently.

export function useLgPayoutOverview(params = {}) {
  return useQuery({
    queryKey: keys.lgPayouts.list(params),
    queryFn: () => lgPayoutService.list(params),
  });
}

export function useLgPayoutDetail(partnerId) {
  return useQuery({
    queryKey: keys.lgPayouts.detail(partnerId),
    queryFn: () => lgPayoutService.getDetail(partnerId),
    enabled: !!partnerId,
  });
}

export function useVerifyLgPayoutDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (partnerId) => lgPayoutService.verify(partnerId),
    onSuccess: (_, partnerId) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
    },
  });
}

// Critical Blocker #2 — the real "ask for changes" action for payout
// details, direct product request. Same invalidation scope as verify above
// (this business's payout status is shown on both the Payouts list/detail
// AND the Onboarding review-detail page).
export function useRejectLgPayoutDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ partnerId, note }) => lgPayoutService.reject(partnerId, note),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
    },
  });
}

// Critical Blocker #3 ("Admin must have full manual control over ALL
// Business data") — admin directly enters/corrects bank details. Same
// invalidation scope as verify/reject above.
export function useAdminEditLgPayoutDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ partnerId, data }) => lgPayoutService.adminEditDetails(partnerId, data),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
    },
  });
}

export function useCreateLgPayoutBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (partnerId) => lgPayoutService.createBatch(partnerId),
    onSuccess: (_, partnerId) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
    },
  });
}

export function useMarkLgBatchPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, reference, paid_at }) => lgPayoutService.markPaid(batchId, { reference, paid_at }),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      if (partnerId) qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
    },
  });
}

export function useCancelLgBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId }) => lgPayoutService.cancelBatch(batchId),
    onSuccess: (_, { partnerId }) => {
      qc.invalidateQueries({ queryKey: keys.lgPayouts.all() });
      if (partnerId) qc.invalidateQueries({ queryKey: keys.lgPayouts.detail(partnerId) });
    },
  });
}
