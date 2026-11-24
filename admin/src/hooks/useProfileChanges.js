import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { profileChangesService } from "@/services/profileChangesService";

export function useProfileChanges(params = {}) {
  return useQuery({
    queryKey: keys.profileChanges.list(params),
    queryFn: () => profileChangesService.list(params),
  });
}

export function useProfileChangeDetail(id) {
  return useQuery({
    queryKey: keys.profileChanges.detail(id),
    queryFn: () => profileChangesService.get(id),
    enabled: !!id,
  });
}

function useInvalidateProfileChanges(id) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.profileChanges.all() });
    if (id) qc.invalidateQueries({ queryKey: keys.profileChanges.detail(id) });
  };
}

export function useApproveProfileChange(id) {
  const invalidate = useInvalidateProfileChanges(id);
  return useMutation({
    mutationFn: (expectedUpdatedAt) => profileChangesService.approve(id, expectedUpdatedAt),
    // Refused because the business just changed it: refetch, so Admin sees what would be published.
    onSettled: invalidate,
  });
}

export function useRejectProfileChange(id) {
  const invalidate = useInvalidateProfileChanges(id);
  return useMutation({
    mutationFn: (note) => profileChangesService.reject(id, note),
    onSuccess: invalidate,
  });
}

export function useRequestProfileChangeUpdates(id) {
  const invalidate = useInvalidateProfileChanges(id);
  return useMutation({
    mutationFn: (note) => profileChangesService.requestChanges(id, note),
    onSuccess: invalidate,
  });
}
