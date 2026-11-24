import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { initiativeTipService } from "@/services/initiativeTipService";

export function useInitiativeTips(params = {}) {
  return useQuery({
    queryKey: keys.initiativeTips.list(params),
    queryFn: () => initiativeTipService.list(params),
  });
}

export function useUpdateInitiativeTipStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => initiativeTipService.updateStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.initiativeTips.all() });
    },
  });
}

export function useDeleteInitiativeTip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => initiativeTipService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.initiativeTips.all() });
    },
  });
}
