import { useQuery, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { claimService } from "../services/claimService";

export function useClaimLocation(scanToken, dealId) {
  return useQuery({
    queryKey: keys.claim.location(scanToken, dealId),
    queryFn: () => claimService.getLocation(scanToken, dealId),
    enabled: !!scanToken,
    retry: false,
  });
}

export function useSubmitClaim() {
  return useMutation({
    mutationFn: (data) => claimService.submitClaim(data),
  });
}
