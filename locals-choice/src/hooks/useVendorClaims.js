import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { vendorClaimsService } from "../services/vendorClaimsService";

export function useVendorClaims(dashboardToken, locationId, dateFilter) {
  return useQuery({
    queryKey: keys.vendorClaims.filtered(dashboardToken, locationId, dateFilter),
    queryFn: () => vendorClaimsService.getClaims(dashboardToken, locationId, dateFilter),
    enabled: !!dashboardToken,
    retry: false,
  });
}

export function useAcceptClaim(dashboardToken) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ claimId, tableNumber }) =>
      vendorClaimsService.acceptClaim(dashboardToken, claimId, tableNumber),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.vendorClaims.all(dashboardToken) });
    },
  });
}

export function useRejectClaim(dashboardToken) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ claimId, tableNumber }) =>
      vendorClaimsService.rejectClaim(dashboardToken, claimId, tableNumber),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.vendorClaims.all(dashboardToken) });
    },
  });
}
