import { useQuery } from "@tanstack/react-query";
import { passReferralService } from "../services/passReferralService";

export function usePassDashboard(token) {
  return useQuery({
    queryKey: ["pass", "dashboard", token],
    queryFn: () => passReferralService.getDashboard(token),
    enabled: !!token,
    retry: false,
  });
}

export function usePassReferrals(token, params = {}) {
  return useQuery({
    queryKey: ["pass", "referrals", token, params],
    queryFn: () => passReferralService.getReferrals(token, params),
    enabled: !!token,
    retry: false,
  });
}
