import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { classificationService } from "@/services/classificationService";

export const classificationKeys = {
  options: ["classification", "options"],
  gift: (id) => ["classification", "gift", id],
};

export function useClassificationOptions() {
  return useQuery({ queryKey: classificationKeys.options, queryFn: () => classificationService.options() });
}

export function useGiftClassification(giftId) {
  return useQuery({ queryKey: classificationKeys.gift(giftId), queryFn: () => classificationService.giftClassification(giftId), enabled: !!giftId });
}

export function useSetGiftClassification(giftId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => classificationService.setGiftClassification(giftId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: classificationKeys.gift(giftId) });
      qc.invalidateQueries({ queryKey: classificationKeys.options }); // usage counts
    },
  });
}

/** add / edit / toggle / reorder an option (kind = "moment" | "interest"); one invalidation point so the lists stay current */
export function useClassificationOptionMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: classificationKeys.options });
  return {
    create: useMutation({ mutationFn: ({ kind, data }) => classificationService.createOption(kind, data), onSuccess: done }),
    update: useMutation({ mutationFn: ({ kind, id, data }) => classificationService.updateOption(kind, id, data), onSuccess: done }),
    toggle: useMutation({ mutationFn: ({ kind, id }) => classificationService.toggleOption(kind, id), onSuccess: done }),
    reorder: useMutation({ mutationFn: ({ kind, ids }) => classificationService.reorderOptions(kind, ids), onSettled: done }),
  };
}
