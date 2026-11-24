import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giveOverviewService } from "@/services/giveOverviewService";

export function useGiveOverview() {
  return useQuery({
    queryKey: keys.giveOverview.all(),
    queryFn: () => giveOverviewService.get(),
  });
}
