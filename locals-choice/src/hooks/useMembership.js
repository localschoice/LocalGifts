import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { membershipService } from "../services/membershipService";

export function useMemberships(params = {}) {
  return useQuery({
    queryKey: keys.membership.list(params),
    queryFn: () => membershipService.list(params),
  });
}

export function useMembership(id) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.membership.detail(id),
    queryFn: () => membershipService.get(id),
    enabled: !!id,
    initialData: () => {
      const allQueries = qc.getQueriesData({ queryKey: keys.membership.lists() });
      for (const [, data] of allQueries) {
        if (Array.isArray(data)) {
          const found = data.find((m) => m.id === id);
          if (found) return found;
        }
      }
    },
  });
}

export function useSubscribeMembership() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => membershipService.subscribe(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.membership.all() });
    },
  });
}
