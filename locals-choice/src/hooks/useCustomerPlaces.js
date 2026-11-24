import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { customerPlacesService } from "../services/customerPlacesService";
import { useMe } from "./useAuth";

// Category detail's "Your places" section — locations the member has liked
// and/or ordered from, scoped to one category. Auth-gated: not fetched at
// all when logged out, so callers should show a sign-in prompt themselves
// rather than relying on an error state.
export function useCustomerPlaces(categorySlug) {
  const { data: me } = useMe();
  const isLoggedIn = !!me;

  return useQuery({
    queryKey: keys.customerPlaces.list(categorySlug),
    queryFn: () => customerPlacesService.list(categorySlug),
    enabled: isLoggedIn && !!categorySlug,
    staleTime: 1000 * 60 * 2,
  });
}
