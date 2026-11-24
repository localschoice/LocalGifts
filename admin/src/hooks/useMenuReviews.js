import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { menuReviewsService } from "@/services/menuReviewsService";

export function useMenuReviews(params) {
  return useQuery({ queryKey: keys.menuReviews.list(params), queryFn: () => menuReviewsService.list(params) });
}

export function useMenuReviewDetail(id) {
  return useQuery({ queryKey: keys.menuReviews.detail(id), queryFn: () => menuReviewsService.get(id), enabled: !!id });
}

function useRefreshAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.menuReviews.all() });
}

export function useApproveMenuReview(id) {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: (expectedHash) => menuReviewsService.approve(id, expectedHash), onSuccess: refresh });
}

export function useRequestMenuChanges(id) {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: ({ feedback, expectedHash }) => menuReviewsService.requestChanges(id, feedback, expectedHash), onSuccess: refresh });
}
