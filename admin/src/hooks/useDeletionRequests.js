import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { deletionRequestsService } from "@/services/deletionRequestsService";

export function useDeletionRequests(params = {}) {
  return useQuery({
    queryKey: keys.deletionRequests.list(params),
    queryFn:  () => deletionRequestsService.list(params),
  });
}

export function useApproveDeletionRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, kind }) => deletionRequestsService.approve(id, kind),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deletionRequests.all() });
    },
  });
}

export function useRejectDeletionRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason, kind }) => deletionRequestsService.reject(id, reason, kind),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deletionRequests.all() });
    },
  });
}
