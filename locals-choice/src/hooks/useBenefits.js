import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { locationService } from "../services/locationService";
import { benefitService } from "../services/benefitService";

// Cross-location benefits feed for Home's "Vandaag te gebruiken" row and
// spotlight card — GET /api/benefits, params: { limit, featured, category }.
// `category` (main category slug) scopes the feed server-side — e.g. My LC's
// category detail "Relevant now" section passes its slug here so each
// category caches independently (the slug flows into the query key via
// `params`, same as every other param already does).
export function useBenefitsFeed(params = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.benefits.list(params),
    queryFn: () => benefitService.list(params),
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}

// A "benefit" isn't its own backend resource yet — it's a deal nested inside a
// location. This fetches the location by slug and picks the matching deal out
// of location.deals, giving BenefitDetails the same shape LocationDetails uses.
// `locale` must be threaded through to getBySlug (same as useLocationBySlug) —
// otherwise the backend defaults to 'nl' and every deal/location title renders
// Dutch regardless of the app's selected locale.
export function useBenefit(locationSlug, dealId, locale) {
  return useQuery({
    queryKey: keys.benefits.detail(locationSlug, dealId, locale),
    queryFn: async () => {
      const location = await locationService.getBySlug(locationSlug, locale);
      const deal = location?.deals?.find((d) => String(d.id) === String(dealId));
      if (!deal) throw new Error("Benefit not found");
      return { location, deal };
    },
    enabled: !!locationSlug && !!dealId,
    staleTime: 1000 * 60 * 5,
  });
}
