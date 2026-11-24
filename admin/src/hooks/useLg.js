import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { lgService } from "@/services/lgService";

export function useLgGiftTemplates(params = {}) {
  return useQuery({
    queryKey: keys.lg.gifts(params),
    queryFn: () => lgService.listGiftTemplates(params),
  });
}

// Critical Blocker #1 — authoritative financial overview hook.
// Returns { payments_received_cents, refunded_cents, value_redeemed_cents,
//           payable_cents, payouts_completed_cents, outstanding_balance_cents }
// that match the same figures Business sees — if Admin and Business show
// different numbers, there is a real data bug, not a display discrepancy.
export function useLgFinancialOverview(locationId) {
  return useQuery({
    queryKey: keys.lg.financialOverview(locationId),
    queryFn: () => lgService.getFinancialOverview(locationId),
  });
}

export function useLgInstances(params = {}) {
  return useQuery({
    queryKey: keys.lg.instances(params),
    queryFn: () => lgService.listInstances(params),
  });
}

export function useLgInstance(id) {
  return useQuery({
    queryKey: keys.lg.instance(id),
    queryFn: () => lgService.getInstance(id),
    enabled: !!id,
  });
}

export function useResendLgDelivery() {
  const qc = useQueryClient();
  return useMutation({
    // Accepts either a bare id (plain resend) or { id, recipientEmail }
    // (correct-then-resend) — kept backward compatible with existing callers.
    mutationFn: (arg) => {
      const { id, recipientEmail } = typeof arg === "string" ? { id: arg, recipientEmail: undefined } : arg;
      return lgService.resendDelivery(id, recipientEmail);
    },
    onSuccess: (_, arg) => {
      const id = typeof arg === "string" ? arg : arg.id;
      qc.invalidateQueries({ queryKey: keys.lg.instance(id) });
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

export function useNotifyLgSender() {
  return useMutation({
    mutationFn: (id) => lgService.notifySender(id),
  });
}

export function useRefundLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, amountCents } = {}) => lgService.refund(id, amountCents),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.lg.instance(id) });
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

function useRefundLockAction(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: keys.lg.instance(vars.id) });
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}
export const useRetryLgRefund = () => useRefundLockAction(({ id }) => lgService.retryRefund(id));
export const useReconcileLgRefund = () => useRefundLockAction(({ id }) => lgService.reconcileRefund(id));
export const useReleaseLgRefund = () => useRefundLockAction(({ id, reason }) => lgService.releaseRefund(id, reason));

// Both review flows use these; `partnerId` refreshes Review Detail's own query (the Gift review sheet passes none).
function useReferenceValueAction(mutationFn, partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
      if (partnerId) return qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
    },
  });
}
export const useVerifyGiftReferenceValue = (partnerId) =>
  useReferenceValueAction(({ giftId, referenceValueCents }) => lgService.verifyGiftReferenceValue(giftId, referenceValueCents), partnerId);
export const useClearGiftReferenceValue = (partnerId) =>
  useReferenceValueAction(({ giftId }) => lgService.clearGiftReferenceValue(giftId), partnerId);

export function useLgDeliveries(params) {
  return useQuery({
    queryKey: keys.lg.deliveries(params),
    queryFn: () => lgService.getDeliveries(params),
    refetchInterval: 60 * 1000, // a monitor: keep it fresh
  });
}

export function useLgAttention() {
  return useQuery({
    queryKey: keys.lg.attention(),
    queryFn: () => lgService.getAttention(),
  });
}

// Point 30 — manual recovery for a stuck LG payment.
export function useRetryStuckLgPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => lgService.retryStuckPayment(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

export function useLgReviews(params = {}) {
  return useQuery({
    queryKey: keys.lg.reviews(params),
    queryFn: () => lgService.listReviews(params),
  });
}

// Point 42 — Admin moderation of obvious abuse/spam.
export function useHideLgReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => lgService.hideReview(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

export function useUnhideLgReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => lgService.unhideReview(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

// TASK 37 (Phase 8, part 4) — per-Gift review queue.
export function useLgGiftReviews(params = {}) {
  return useQuery({
    queryKey: keys.lg.giftReviews(params),
    queryFn: () => lgService.listGiftReviews(params),
  });
}

export function useApproveGiftReview() {
  const qc = useQueryClient();
  return useMutation({
    // A5: { id, translationsConfirmed } (a plain id still works)
    mutationFn: (arg) => (typeof arg === 'object' ? lgService.approveGiftReview(arg.id, arg.translationsConfirmed) : lgService.approveGiftReview(arg)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}

export function useRejectGiftReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }) => lgService.rejectGiftReview(id, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lg.all() });
    },
  });
}
