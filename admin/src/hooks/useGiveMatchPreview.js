import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giveMatchPreviewService } from "@/services/giveMatchPreviewService";

/** Only runs when `enabled` — the admin explicitly submits the form (spec's own "test the flow" framing, not a live-as-you-type preview). */
export function useGiveMatchPreview(params, enabled) {
  return useQuery({
    queryKey: keys.giveMatchPreview.list(params),
    queryFn: () => giveMatchPreviewService.run(params),
    enabled,
  });
}

export function useGiveTaxonomyOptions() {
  return useQuery({
    queryKey: ["giveMatchPreview", "taxonomy"],
    queryFn: () => giveMatchPreviewService.taxonomy(),
    staleTime: 60 * 1000,
  });
}

export function useGivePlacesSearch(search) {
  return useQuery({
    queryKey: ["giveMatchPreview", "places", search],
    queryFn: () => giveMatchPreviewService.places(search),
    enabled: search.trim().length >= 2,
  });
}
