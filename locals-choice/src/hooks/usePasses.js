import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { passService } from "../services/passService";

export function usePasses(params = {}) {
  return useQuery({
    queryKey: keys.passes.list(params),
    queryFn: () => passService.list(params),
  });
}

export function usePass(id) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.passes.detail(id),
    queryFn: () => passService.get(id),
    enabled: !!id,
    initialData: () => {
      const allQueries = qc.getQueriesData({ queryKey: keys.passes.lists() });
      for (const [, data] of allQueries) {
        if (Array.isArray(data)) {
          const found = data.find((p) => p.id === id);
          if (found) return found;
        }
      }
    },
  });
}

export function useMyPasses() {
  return useQuery({
    queryKey: ["passes", "my"],
    queryFn: () => passService.myPasses(),
  });
}

// GET /api/pass/types — public, no auth. { pass_types: [{ pass_type, label, price_cents }] }
export function usePassTypes() {
  return useQuery({
    queryKey: keys.passTypes.all(),
    queryFn: () => passService.getTypes(),
    staleTime: 1000 * 60 * 30,
  });
}

export function usePassByToken(token) {
  return useQuery({
    queryKey: keys.customerPass.byToken(token),
    queryFn: () => passService.getByToken(token),
    enabled: !!token,
    retry: false,
  });
}

export function useValidatePass(passId) {
  return useQuery({
    queryKey: keys.validate.pass(passId),
    queryFn: () => passService.validate(passId),
    enabled: !!passId,
    retry: false,
    staleTime: Infinity,       // one-shot display — result never needs to auto-refresh
    refetchOnWindowFocus: false,
  });
}

export function usePurchasePass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => passService.purchase(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.passes.all() });
    },
  });
}
