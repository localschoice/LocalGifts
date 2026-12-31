"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { selectedPageTextsService, siteContactService } from "@/services/websitePhaseService";

/** Contact details (Coming Soon page + Selected emails), client brief 31 Dec 2026. */
export function useSiteContact() {
  return useQuery({ queryKey: keys.siteContact(), queryFn: siteContactService.get });
}

export function useSaveSiteContact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value) => siteContactService.set(value),
    onSuccess: (result) => qc.setQueryData(keys.siteContact(), (old) => ({ ...old, ...result })),
  });
}

/** Selected ideas-page questions, answers and buttons (one set for all businesses), client 31 Dec 2026. */
export function useSelectedPageTexts() {
  return useQuery({ queryKey: keys.selectedHaarlem.pageTexts(), queryFn: selectedPageTextsService.get });
}

export function useSaveSelectedPageTexts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value) => selectedPageTextsService.set(value),
    onSuccess: (result) => qc.setQueryData(keys.selectedHaarlem.pageTexts(), (old) => ({ ...old, ...result })),
  });
}
