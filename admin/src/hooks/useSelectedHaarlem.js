"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { selectedService } from "@/services/selectedService";

export const useSelectedInvitations = () => useQuery({ queryKey: keys.selectedHaarlem.list(), queryFn: selectedService.list });
export const useSelectedReplies = () => useQuery({ queryKey: keys.selectedHaarlem.replies(), queryFn: selectedService.replies });
export const useSelectedTeam = (enabled) => useQuery({ queryKey: keys.selectedHaarlem.team(), queryFn: selectedService.team, enabled: !!enabled });
export const useSelectedOfferHistory = (slug) =>
  useQuery({ queryKey: keys.selectedHaarlem.offerHistory(slug), queryFn: () => selectedService.offerHistory(slug), enabled: !!slug });

// Any link or reply change can move the counts in the list, so both are refreshed.
function useSelectedMutation(fn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.selectedHaarlem.all() }) });
}

export const useIssueSelectedLink = () => useSelectedMutation(({ slug, ...opts }) => selectedService.issue(slug, opts));
export const useRevokeSelectedLink = () => useSelectedMutation((id) => selectedService.revoke(id));
export const useUpdateSelectedReply = () => useSelectedMutation(({ id, ...patch }) => selectedService.updateReply(id, patch));
export const useDeleteSelectedTestData = () => useSelectedMutation(() => selectedService.deleteTestData());
// Refreshed after a refusal too, so a stale version is replaced by what is stored.
export const useChangeSelectedOffer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, ...input }) => selectedService.changeOffer(slug, input),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.selectedHaarlem.all() }),
  });
};
export const useRecordSelectedContact = () => useSelectedMutation(({ slug, ...body }) => selectedService.recordContact(slug, body));
export const useEraseSelectedContacts = () => useSelectedMutation((slug) => selectedService.eraseContacts(slug));
export const useSetSelectedTeamMember = () => useSelectedMutation(({ adminId, ...body }) => selectedService.setTeamMember(adminId, body));
