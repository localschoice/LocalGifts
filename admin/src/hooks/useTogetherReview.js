import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { togetherReviewService } from "@/services/togetherReviewService";

export function useTogetherReview(filter = "not_sure") {
  return useQuery({
    queryKey: keys.togetherReview.list(filter),
    queryFn: () => togetherReviewService.list(filter),
  });
}

/** Number of Gifts that still need an Admin action: "Not sure" answers plus "Yes" answers waiting for verification. */
export function useTogetherReviewCount() {
  const { data } = useTogetherReview("all");
  if (!data) return null;
  return (data.gifts ?? []).filter((g) => g.together_eligible === "unknown" || (g.together_eligible === "yes" && !g.verified)).length;
}

/** `mutate({ giftId, verified })`. Refreshes the review lists and the Give Gift detail. */
export function useSetTogetherVerified() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ giftId, verified }) => (verified ? togetherReviewService.verify(giftId) : togetherReviewService.unverify(giftId)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.togetherReview.all() });
      qc.invalidateQueries({ queryKey: keys.giveGift.all() });
    },
  });
}
