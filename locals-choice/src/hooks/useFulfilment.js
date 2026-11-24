import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { fulfilmentService } from "../services/fulfilmentService";

// method/lat/lng/date drive the query key so switching the toggle, moving the
// pin, or flipping today/tomorrow each refetch independently. lat/lng are the
// customer's picked delivery point — distance-matched server-side against the
// location's delivery zones; this hook does no geocoding of its own.
export function useFulfilmentOptions(slug, { method, lat, lng, date } = {}) {
  const params = { method: method ?? null, lat: lat ?? null, lng: lng ?? null, date: date ?? "today" };
  return useQuery({
    queryKey: keys.fulfilmentOptions.detail(slug, params),
    queryFn: () => fulfilmentService.getOptions(slug, params),
    enabled: !!slug,
  });
}
