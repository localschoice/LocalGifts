import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { featuredDealsService } from "@/services/featuredDealsService";

export function useFeaturedDeals() {
  return useQuery({
    queryKey: keys.featuredDeals.list(),
    queryFn: featuredDealsService.list,
  });
}

export function useCreateFeaturedDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => featuredDealsService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredDeals.all() });
    },
  });
}

export function useUpdateFeaturedDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => featuredDealsService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredDeals.all() });
    },
  });
}

export function useToggleFeaturedDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => featuredDealsService.toggle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredDeals.all() });
    },
  });
}

export function useDeleteFeaturedDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => featuredDealsService.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredDeals.all() });
    },
  });
}
