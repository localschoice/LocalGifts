import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giftChangesService } from "@/services/giftChangesService";

export function useGiftChanges(params = {}) {
  return useQuery({
    queryKey: keys.giftChanges.list(params),
    queryFn: () => giftChangesService.list(params),
  });
}

export function useGiftChangeDetail(id) {
  return useQuery({
    queryKey: keys.giftChanges.detail(id),
    queryFn: () => giftChangesService.get(id),
    enabled: !!id,
  });
}

function useInvalidateGiftChanges(id) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.giftChanges.all() });
    if (id) qc.invalidateQueries({ queryKey: keys.giftChanges.detail(id) });
  };
}

export function useApproveGiftChange(id) {
  const invalidate = useInvalidateGiftChanges(id);
  return useMutation({
    // A5: (expectedUpdatedAt) or ({ expectedUpdatedAt, translationsConfirmed })
    mutationFn: (arg) => (arg && typeof arg === 'object' ? giftChangesService.approve(id, arg.expectedUpdatedAt, arg.translationsConfirmed) : giftChangesService.approve(id, arg)),
    // Refused because the business just changed it: refetch, so Admin sees what would be published.
    onSettled: invalidate,
  });
}

export function useRejectGiftChange(id) {
  const invalidate = useInvalidateGiftChanges(id);
  return useMutation({
    mutationFn: (note) => giftChangesService.reject(id, note),
    onSuccess: invalidate,
  });
}

export function useRequestGiftChangeUpdates(id) {
  const invalidate = useInvalidateGiftChanges(id);
  return useMutation({
    mutationFn: (note) => giftChangesService.requestChanges(id, note),
    onSuccess: invalidate,
  });
}
