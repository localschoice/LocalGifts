import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { auditLogService } from "@/services/auditLogService";

export function useAuditLog(params = {}) {
  return useQuery({
    queryKey: keys.auditLog.list(params),
    queryFn: () => auditLogService.list(params),
    placeholderData: keepPreviousData,
  });
}

export function useAuditLogOptions() {
  return useQuery({
    queryKey: keys.auditLog.options(),
    queryFn: () => auditLogService.options(),
    staleTime: Infinity,
  });
}
