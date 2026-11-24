import { useQuery } from "@tanstack/react-query";
import { partnerService } from "../services/partnerService";

export function usePartnerDashboard(token) {
  return useQuery({
    queryKey: ["partner", "dashboard", token],
    queryFn: () => partnerService.getDashboard(token),
    enabled: !!token,
    retry: false,
  });
}

export function usePartnerReferrals(token, params = {}) {
  return useQuery({
    queryKey: ["partner", "referrals", token, params],
    queryFn: () => partnerService.getReferrals(token, params),
    enabled: !!token,
    retry: false,
  });
}
