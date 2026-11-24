import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { passService } from "@/services/passService";

export function usePasses(params = {}) {
  return useQuery({
    queryKey: keys.passes.list(params),
    queryFn: () => passService.list(params),
  });
}

export function usePass(id) {
  return useQuery({
    queryKey: keys.passes.detail(id),
    queryFn: () => passService.get(id),
    enabled: !!id,
  });
}

export function useResendPassEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, email }) => passService.resendEmail(id, email),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.passes.detail(id) });
    },
  });
}
