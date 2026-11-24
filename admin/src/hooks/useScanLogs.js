import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { scanLogService } from "@/services/scanLogService";

export function useScanLogs(params = {}) {
  return useQuery({
    queryKey: keys.scanLogs.list(params),
    queryFn: () => scanLogService.list(params),
  });
}
