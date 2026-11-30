import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { googleLinksService } from "@/services/googleLinksService";

/** Client answer 4 (30 Nov 2026): Google listing links of one status (pending / auto / approved / rejected / unlinked / all). */
export function useGoogleLinks(status = "pending") {
  return useQuery({
    queryKey: keys.googleLinks.list(status),
    queryFn: () => googleLinksService.list(status),
  });
}

/** Approve / reject / unlink one link; refreshes the queue and the business page of that location. */
export function useDecideGoogleLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ linkId, decision, note }) => googleLinksService.decide(linkId, decision, note),
    onSuccess: (state) => {
      qc.invalidateQueries({ queryKey: keys.googleLinks.all() });
      if (state?.ours?.id) qc.invalidateQueries({ queryKey: keys.giveBusiness.detail(state.ours.id) });
    },
  });
}
