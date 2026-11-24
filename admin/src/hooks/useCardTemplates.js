import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { cardTemplatesService } from "@/services/cardTemplatesService";

/** LocalGifts 1.0 section 6/14 — the Gift Card templates (+ Moments, card moments, occasion keys, themes for the pickers). */
export function useAdminCardTemplates() {
  return useQuery({
    queryKey: keys.cardTemplates.list(),
    queryFn: () => cardTemplatesService.list(),
  });
}

function useCardTemplateMutation(fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.cardTemplates.all() }),
  });
}

export const useUpdateCardTemplate = () => useCardTemplateMutation(({ id, data }) => cardTemplatesService.update(id, data));
export const useSetCardTemplateMoments = () => useCardTemplateMutation(({ id, momentKeys }) => cardTemplatesService.setMoments(id, momentKeys));
export const useUpsertCardTemplateOccasion = () => useCardTemplateMutation(({ id, data }) => cardTemplatesService.upsertOccasion(id, data));
export const useSetCardMomentCards = () => useCardTemplateMutation(({ id, cardCodes }) => cardTemplatesService.setMomentCards(id, cardCodes));
export const useRemoveCardTemplateOccasion = () => useCardTemplateMutation(({ id, occasionKey }) => cardTemplatesService.removeOccasion(id, occasionKey));
