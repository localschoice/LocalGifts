import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { dashboardService } from "@/services/dashboardService";

export function useDashboardStats() {
  return useQuery({
    queryKey: keys.dashboard.stats(),
    queryFn: () => dashboardService.stats(),
  });
}
