import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { featuredLocationService } from "@/services/featuredLocationService";

export function useFeaturedLocation() {
  return useQuery({
    queryKey: keys.featuredLocation.detail(),
    queryFn: featuredLocationService.get,
  });
}

export function useSetFeaturedLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (locationId) => featuredLocationService.set(locationId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredLocation.all() });
    },
  });
}

export function useClearFeaturedLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: featuredLocationService.clear,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredLocation.all() });
    },
  });
}
