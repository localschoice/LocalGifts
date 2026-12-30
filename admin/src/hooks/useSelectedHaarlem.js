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

// Mailbeheer (client package 30 Dec 2026). Every answer that carries the editor state replaces the cached copy, also after a
// refusal (a stale version, or a refused send), so the screen always shows what is stored.
export const useSelectedMail = (slug) =>
  useQuery({ queryKey: keys.selectedHaarlem.mail(slug), queryFn: () => selectedService.mail(slug), enabled: !!slug });

function useMailMutation(fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, { slug }) => { if (r?.mail) qc.setQueryData(keys.selectedHaarlem.mail(slug), { ok: true, mail: r.mail }); },
    onError: (err, { slug }) => { if (err?.data?.mail) qc.setQueryData(keys.selectedHaarlem.mail(slug), { ok: true, mail: err.data.mail }); },
    onSettled: (_r, _e, { slug }) => {
      qc.invalidateQueries({ queryKey: keys.selectedHaarlem.list() });
      qc.invalidateQueries({ queryKey: keys.selectedHaarlem.mail(slug) });
    },
  });
}

export const useSaveSelectedMail = () => useMailMutation(({ slug, ...input }) => selectedService.saveMail(slug, input));
export const useSendSelectedMail = () => useMailMutation(({ slug, ...input }) => selectedService.sendMail(slug, input));
export const useReconcileSelectedMail = () => useMailMutation(({ slug, ...input }) => selectedService.reconcileMail(slug, input));
export const usePreviewSelectedMail = () => useMutation({ mutationFn: ({ slug, values }) => selectedService.previewMail(slug, values) });
