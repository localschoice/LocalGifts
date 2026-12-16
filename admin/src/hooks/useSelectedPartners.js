import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { selectedPartnersService } from "@/services/selectedPartnersService";

export function useOfferOptions() {
  return useQuery({ queryKey: [...keys.selectedPartners.all(), "options"], queryFn: selectedPartnersService.offerOptions, staleTime: Infinity });
}

export function usePartnerOffer(partnerId, { enabled = true } = {}) {
  return useQuery({ queryKey: keys.selectedPartners.offer(partnerId), queryFn: () => selectedPartnersService.partnerOffer(partnerId), enabled: !!partnerId && enabled });
}

export function useReissueOffer(partnerId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => selectedPartnersService.reissue(partnerId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.selectedPartners.all() }),
  });
}

export function useResendOfferEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (emailId) => selectedPartnersService.resendEmail(emailId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.selectedPartners.all() }),
  });
}

export function useReminderSettings() {
  return useQuery({ queryKey: keys.selectedPartners.settings(), queryFn: selectedPartnersService.settings });
}

export function useSaveReminderSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reminders) => selectedPartnersService.saveSettings(reminders),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.selectedPartners.settings() }),
  });
}

export function useFollowUpQueue() {
  return useQuery({ queryKey: keys.selectedPartners.followUp(), queryFn: selectedPartnersService.followUp });
}

export function useSelectedPartnersReport(params) {
  return useQuery({ queryKey: keys.selectedPartners.report(params), queryFn: () => selectedPartnersService.report(params) });
}
