import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { claimsService } from "@/services/claimsService";

export function useClaims(params = {}) {
  return useQuery({
    queryKey: keys.claims.list(params),
    queryFn:  () => claimsService.list(params),
  });
}
