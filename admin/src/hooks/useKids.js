"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { kidsService } from "@/services/kidsService";

export function useKidsSettings() {
  return useQuery({ queryKey: keys.kids.settings(), queryFn: kidsService.settings });
}

// Every Kids change can move a region across the threshold, so all Kids data is refreshed.
function useKidsMutation(fn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.kids.all() }) });
}

export const useSaveKidsSettings = () => useKidsMutation((body) => kidsService.saveSettings(body));
export const useSetKidsRegionMode = () => useKidsMutation(({ areaId, mode }) => kidsService.setRegionMode(areaId, mode));
export const useSaveKidsReview = () => useKidsMutation(({ giftId, body }) => kidsService.saveReview(giftId, body));

export function useKidsReviews(status) {
  return useQuery({ queryKey: keys.kids.reviews(status), queryFn: () => kidsService.reviews(status) });
}
