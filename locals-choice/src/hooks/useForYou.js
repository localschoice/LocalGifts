import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { forYouService } from "../services/forYouService";
import { useMe } from "./useAuth";

// My LC Home's "For You" strip — GET /api/customer/for-you, auth-gated same
// as "Your places" (401 logged out), so it's simply not fetched when logged
// out rather than surfacing that as an error.
export function useForYouFeed({ limit, locale } = {}) {
  const { data: me } = useMe();
  const isLoggedIn = !!me;

  return useQuery({
    queryKey: keys.forYou.list({ limit, locale }),
    queryFn: () => forYouService.list({ limit, locale }),
    enabled: isLoggedIn,
    staleTime: 1000 * 60 * 2,
  });
}
