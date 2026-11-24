import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { placeTipService } from "@/services/placeTipService";

export function usePlaceTips(params = {}) {
  return useQuery({
    queryKey: keys.placeTips.list(params),
    queryFn: () => placeTipService.list(params),
  });
}

export function useUpdatePlaceTipStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => placeTipService.updateStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.placeTips.all() });
    },
  });
}

export function useDeletePlaceTip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => placeTipService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.placeTips.all() });
    },
  });
}
