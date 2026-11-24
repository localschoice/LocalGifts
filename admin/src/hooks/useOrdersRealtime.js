import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";

// Migration 200 closed the public key's access to orders/claims, so these
// boards refresh on a timer instead of a Supabase Realtime subscription.
export const LIVE_REFRESH_MS = 15_000;

/**
 * Order board — keeps the orders list fresh (new order placed, status moved
 * from another device/tab, etc).
 *
 * Returns `isLive` so the page can show a Live badge.
 */
export function useOrdersBoardRealtime(locationId) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!locationId) return;
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["business", "orders"] });
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [locationId, queryClient]);

  return { isLive: !!locationId };
}

/**
 * Order detail page — keeps a single order fresh. Returns `isLive` same as
 * useOrdersBoardRealtime above.
 */
export function useOrderRealtime(orderId) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!orderId) return;
    const timer = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: keys.business.order(orderId) });
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [orderId, queryClient]);

  return { isLive: !!orderId };
}
