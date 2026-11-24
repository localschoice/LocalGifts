import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { offerService } from "../services/offerService";

// Public menu read for a location — GET /api/locations/:slug/offers.
// Defaults to status=all (the full live catalog) since the menu tab should
// show everything a partner has published, not just what's wired up for
// direct ordering yet.
export function useLocationOffers(slug, { locale, status = "all" } = {}) {
  const params = { locale: locale ?? "nl", status };
  return useQuery({
    queryKey: keys.offers.list(slug, params),
    queryFn: () => offerService.list(slug, params),
    enabled: !!slug,
    staleTime: 1000 * 60 * 5,
  });
}
