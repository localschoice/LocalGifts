import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LIVE_REFRESH_MS } from "@/hooks/useOrdersRealtime";

/**
 * Claims board — keeps the claims list fresh (new QR claim created,
 * accepted/rejected from another device or tab, the expireClaims job flips a
 * stale one to 'expired').
 *
 * Returns `isLive` so the page can show a Live badge.
 */
export function useClaimsBoardRealtime(locationId) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!locationId) return;
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["business", "claims"] });
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [locationId, queryClient]);

  return { isLive: !!locationId };
}
