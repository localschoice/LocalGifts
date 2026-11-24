import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giveGiftService } from "@/services/giveGiftService";

// Direct user request — the Gifts directory list.
export function useGiveGifts(params = {}) {
  return useQuery({
    queryKey: keys.giveGift.list(params),
    queryFn: () => giveGiftService.list(params),
  });
}

export function useGiveGift(id) {
  return useQuery({
    queryKey: keys.giveGift.detail(id),
    queryFn: () => giveGiftService.get(id),
    enabled: !!id,
  });
}

function useGiveGiftMutation(id, mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      qc.setQueryData(keys.giveGift.detail(id), data);
    },
  });
}

export function useUpdateGiveGiftBaseFields(id) {
  return useGiveGiftMutation(id, (data) => giveGiftService.updateBaseFields(id, data));
}

export function useSetGiveGiftStatus(id) {
  return useGiveGiftMutation(id, (status) => giveGiftService.setStatus(id, status));
}

export function useSetGiveGiftOccasions(id) {
  return useGiveGiftMutation(id, (occasionIds) => giveGiftService.setOccasions(id, occasionIds));
}

