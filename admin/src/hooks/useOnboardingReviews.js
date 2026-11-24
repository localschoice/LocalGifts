import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { onboardingReviewsService } from "@/services/onboardingReviewsService";

export function useOnboardingReviews(params = {}) {
  return useQuery({
    queryKey: keys.onboardingReviews.list(params),
    queryFn:  () => onboardingReviewsService.list(params),
  });
}

// TASK 4 — Review Detail.
export function useOnboardingReviewDetail(partnerId) {
  return useQuery({
    queryKey: keys.onboardingReviews.detail(partnerId),
    queryFn:  () => onboardingReviewsService.get(partnerId),
    enabled:  !!partnerId,
  });
}
