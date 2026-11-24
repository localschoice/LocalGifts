import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { memberRelationshipsService } from "@/services/memberRelationshipsService";

export function useMemberRelationships(params = {}) {
  return useQuery({
    queryKey: keys.memberRelationships.list(params),
    queryFn: () => memberRelationshipsService.list(params),
  });
}

export function useMemberRelationship(id) {
  return useQuery({
    queryKey: keys.memberRelationships.detail(id),
    queryFn: () => memberRelationshipsService.get(id),
    enabled: !!id,
  });
}

export function useCorrectRank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rank, reason }) => memberRelationshipsService.correctRank(id, { rank, reason }),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: keys.memberRelationships.all() });
      qc.invalidateQueries({ queryKey: keys.memberRelationships.detail(id) });
    },
  });
}
