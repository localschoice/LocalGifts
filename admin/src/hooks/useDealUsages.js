import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { dealUsageService } from "@/services/dealUsageService";

export function useDealUsages(params = {}) {
  return useQuery({
    queryKey: keys.dealUsages.list(params),
    queryFn: () => dealUsageService.list(params),
  });
}
