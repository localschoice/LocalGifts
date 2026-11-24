import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { featuredBenefitService } from "@/services/featuredBenefitService";

export function useFeaturedBenefit() {
  return useQuery({
    queryKey: keys.featuredBenefit.detail(),
    queryFn: featuredBenefitService.get,
  });
}

export function useSetFeaturedBenefit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (benefitId) => featuredBenefitService.set(benefitId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredBenefit.all() });
    },
  });
}

export function useClearFeaturedBenefit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: featuredBenefitService.clear,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.featuredBenefit.all() });
    },
  });
}
