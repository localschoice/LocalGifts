import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { occasionRevealService } from "@/services/occasionRevealService";

/** Gift Reveal V10 — every occasion with its Reveal page-1 copy (or null), the occasion categories and the icons in use. */
export function useOccasionReveal() {
  return useQuery({
    queryKey: keys.occasionReveal.list(),
    queryFn: () => occasionRevealService.list(),
  });
}

export function useSaveOccasionReveal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, data }) => occasionRevealService.save(itemId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.occasionReveal.all() });
    },
  });
}
