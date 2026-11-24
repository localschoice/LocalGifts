import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { assistedOnboardingService } from "@/services/assistedOnboardingService";

export function useAssistedOptions() {
  return useQuery({
    queryKey: ["assistedOnboarding", "options"],
    queryFn: () => assistedOnboardingService.getOptions(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useAssistedDrafts() {
  return useQuery({
    queryKey: keys.assistedOnboarding.drafts(),
    queryFn: () => assistedOnboardingService.listDrafts(),
  });
}

export function useAssistedDraft(partnerId) {
  return useQuery({
    queryKey: keys.assistedOnboarding.draft(partnerId),
    queryFn: () => assistedOnboardingService.getDraft(partnerId),
    enabled: !!partnerId,
  });
}

export function useSaveAssistedDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => assistedOnboardingService.saveDraft(data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.drafts() });
      if (data?.partnerId) {
        qc.invalidateQueries({ queryKey: keys.assistedOnboarding.draft(data.partnerId) });
        qc.invalidateQueries({ queryKey: keys.partners.detail(data.partnerId) });
      }
      qc.invalidateQueries({ queryKey: keys.partners.all() });
    },
  });
}

export function useSubmitAndApproveAssisted(partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => assistedOnboardingService.submitAndApprove(partnerId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.draft(partnerId) });
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.drafts() });
      qc.invalidateQueries({ queryKey: keys.partners.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}

export function useGeneratePaymentLink(partnerId) {
  return useMutation({
    mutationFn: (data) => assistedOnboardingService.generatePaymentLink(partnerId, data),
  });
}

export function useVerifyAssistedPayment(partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => assistedOnboardingService.verifyPayment(partnerId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.draft(partnerId) });
      qc.invalidateQueries({ queryKey: keys.partners.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
    },
  });
}

export function useHandoverAccount(partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => assistedOnboardingService.handover(partnerId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.draft(partnerId) });
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.drafts() });
    },
  });
}

export function useConfirmAssistedGoLive(partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (correlationId) => assistedOnboardingService.confirmGoLive(partnerId, correlationId),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.assistedOnboarding.draft(partnerId) });
      qc.invalidateQueries({ queryKey: keys.partners.detail(partnerId) });
      qc.invalidateQueries({ queryKey: keys.partners.all() });
      qc.invalidateQueries({ queryKey: keys.onboardingReviews.all() });
    },
  });
}
