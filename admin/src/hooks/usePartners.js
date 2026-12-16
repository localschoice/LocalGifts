import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { partnerService } from "@/services/partnerService";

export function usePartners(params = {}) {
  return useQuery({
    queryKey: keys.partners.list(params),
    queryFn: () => partnerService.list(params),
  });
}

export function usePartner(id) {
  return useQuery({
    queryKey: keys.partners.detail(id),
    queryFn: () => partnerService.get(id),
    enabled: !!id,
  });
}

export function useCreatePartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => partnerService.create(data),
    onSuccess: () => {
      // Bust every partners query — list refetches with the new row included
      qc.invalidateQueries({ queryKey: keys.partners.all() });
    },
  });
}

export function useSendPartnerDashboardEmail() {
  return useMutation({
    mutationFn: (id) => partnerService.sendDashboardEmail(id),
  });
}

export function useResendPartnerInvite() {
  return useMutation({
    mutationFn: (id) => partnerService.resendInvite(id),
  });
}

// TASK 36 (Phase 8, part 2) — merchant self-registration onboarding review.
// All four invalidate the SAME `keys.partners.detail(id)` + `.all()` (list,
// for its status badge) — mirroring useTogglePartner's own invalidation
// scope, not the optimistic-update pattern (these are review actions with
// real server-side gating/side effects, not a simple flip — no benefit to
// guessing the result client-side before the server confirms it).
//
// Onboarding Admin (Track 04, TASK 4) addition: the 3 decision mutations
// also invalidate `keys.onboardingReviews.*` — these hooks are now called
// from BOTH `PartnerDetailModal.jsx` (a quick read-only summary + link,
// per that task's own §2c decision) AND the new canonical
// `/admin/onboarding/:partnerId` Review Detail page, and the latter reads
// through the onboardingReviews query family, not `keys.partners`. Reused
// as-is per task 4's own explicit instruction not to reimplement these —
// only the invalidation scope grew, the mutation logic didn't change.
// Direct user bug fix (2026-09-15): "looks glitchy" — the two verification
// checkboxes shared ONE mutation object, so ticking either disabled BOTH
// (`isPending` is mutation-wide) and neither reflected the new checked
// state until the round trip finished and the invalidated queries
// refetched, reading as a checkbox that doesn't respond then jumps.
// Optimistic update: write the new value into both cache shapes this data
// is read through immediately (`onboardingReviews.detail`, the shape this
// page itself reads via `data.partner`, and `partners.detail`, the shape
// `usePartner`/PartnerDetailModal read directly) so the checkbox flips the
// instant it's clicked; roll back to the snapshot on a real failure.
export function useUpdatePartnerVerification(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => partnerService.updateVerification(id, data),
    onMutate: async (patch) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: keys.partners.detail(id) }),
        qc.cancelQueries({ queryKey: keys.onboardingReviews.detail(id) }),
      ]);
      const prevPartner = qc.getQueryData(keys.partners.detail(id));
      const prevReview = qc.getQueryData(keys.onboardingReviews.detail(id));
      if (prevPartner) {
        qc.setQueryData(keys.partners.detail(id), { ...prevPartner, ...patch });
      }
      if (prevReview) {
        qc.setQueryData(keys.onboardingReviews.detail(id), {
          ...prevReview,
          partner: { ...prevReview.partner, ...patch },
        });
      }
      return { prevPartner, prevReview };
    },
    onError: (err, patch, context) => {
      if (context?.prevPartner) qc.setQueryData(keys.partners.detail(id), context.prevPartner);
      if (context?.prevReview) qc.setQueryData(keys.onboardingReviews.detail(id), context.prevReview);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(id) });
    },
  });
}

export function useApprovePartnerOnboarding(id) {
  const qc = useQueryClient();
  return useMutation({
    // A5 translations confirmation; Selected Partners: `{ translationsConfirmed, offer: { freeMonths, reason } }`.
    mutationFn: (arg = false) => (typeof arg === "object" && arg !== null
      ? partnerService.approveOnboarding(id, arg.translationsConfirmed === true, arg.offer ?? null)
      : partnerService.approveOnboarding(id, arg === true)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
      qc.invalidateQueries({ queryKey: keys.selectedPartners.all() });
    },
  });
}

export function useRequestPartnerChanges(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (note) => partnerService.requestOnboardingChanges(id, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

export function useRejectPartnerOnboarding(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (note) => partnerService.rejectOnboarding(id, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

// Direct project-owner request (2026-09-18) — `rejected` -> `in_review`,
// same invalidation scope as the 3 decision mutations above.
export function useReopenPartnerOnboarding(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => partnerService.reopenOnboarding(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

// Accept post-approval material changes (new approved revision). Same
// invalidation scope as the decision mutations above.
export function useAcceptCurrentOnboardingData(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => partnerService.acceptCurrentData(id),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

// Onboarding Admin (Track 04, TASK 5) — Confirm Go Live. Same invalidation
// scope as the 3 decision mutations above (partners.detail/.all +
// onboardingReviews.all) — this is the 4th and final real state-changing
// onboarding action, reusing the exact same "let the server confirm, then
// invalidate and refetch" posture, never an optimistic update (per this
// task's own explicit "never show a misleading LIVE success" rule — the
// refetched server state, not the mutation's own resolved value, is what
// the UI should trust as final, see the page component's own doc comment).
export function useConfirmGoLive(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (correlationId) => partnerService.confirmGoLive(id, correlationId),
    onSettled: () => {
      // onSettled (not onSuccess) — invalidate on BOTH success and failure.
      // A network error on the client side after a real server-side success
      // is exactly the "ambiguous response" case this task's brief calls
      // out; invalidating unconditionally means the next render always
      // reflects real server state, not the mutation's own local verdict.
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

// Critical Blocker #3 ("Admin must have full manual control over ALL
// Business data") — admin-initiated subscription cancel. Same
// invalidate-on-settle posture as useConfirmGoLive: the onboarding review
// page's own subscription readout should always reflect real server state.
export function useCancelPartnerSubscription(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => partnerService.cancelSubscription(id),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(id) });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

// Client doc "LG - Review" point 4 — Admin can now change a business's
// primary language, not just view it (PartnerDetailSheet.jsx).
export function useUpdatePartnerLocale(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (locale) => partnerService.updateLocale(id, locale),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.detail(id) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
    },
  });
}

export function useTogglePartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => partnerService.toggle(id),

    // Flip active flag immediately in cache — no flicker
    onMutate: async (id) => {
      // Cancel any in-flight refetches so they don't overwrite our optimistic update
      await qc.cancelQueries({ queryKey: keys.partners.all() });

      // Snapshot current cache for every active list query
      const previousData = qc.getQueriesData({ queryKey: keys.partners.all() });

      // Apply optimistic flip across all cached list results
      qc.setQueriesData({ queryKey: keys.partners.all() }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((p) => (p.id === id ? { ...p, active: !p.active } : p));
      });

      return { previousData };
    },

    // Server confirmed — mark stale so the list silently refetches in the background
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.partners.all() });
    },

    // Roll back to snapshot if the request failed
    onError: (_err, _id, context) => {
      if (context?.previousData) {
        context.previousData.forEach(([queryKey, data]) => {
          qc.setQueryData(queryKey, data);
        });
      }
    },
  });
}

// Mollie Connect (8 Dec 2026): read-only connection status for the partner detail view, and "Refresh" (re-read from Mollie). The
// refreshed status also lands in the onboarding review detail (its Confirm Go Live checklist reads `mollie` from there).
export function usePartnerMollie(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.partners.mollie(id),
    queryFn: () => partnerService.getMollie(id),
    enabled: enabled && !!id,
    retry: false,
  });
}

export function useSyncPartnerMollie(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => partnerService.syncMollie(id),
    onSuccess: (data) => qc.setQueryData(keys.partners.mollie(id), data),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(id) }),
  });
}
