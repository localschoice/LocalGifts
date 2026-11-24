import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { locationService } from "../services/locationService";
import { apiFetch } from "../lib/api";

export function useFeaturedLocation(locale) {
  return useQuery({
    queryKey: keys.featuredLocation.byLocale(locale),
    queryFn: () => apiFetch(`/api/featured-location?locale=${locale ?? 'en'}`).catch(() => null),
    staleTime: 1000 * 60 * 5,
  });
}

export function useLocations(params = {}) {
  return useQuery({
    queryKey: keys.locations.list(params),
    queryFn: () => locationService.list(params),
  });
}

export function useLocation(id) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.locations.detail(id),
    queryFn: () => locationService.get(id),
    enabled: !!id,
    initialData: () => {
      const allQueries = qc.getQueriesData({ queryKey: keys.locations.lists() });
      for (const [, data] of allQueries) {
        if (Array.isArray(data)) {
          const found = data.find((l) => l.id === id);
          if (found) return found;
        }
      }
    },
  });
}

export function useLocationBySlug(slug, locale) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.locations.bySlug(slug, locale),
    queryFn: () => locationService.getBySlug(slug, locale),
    enabled: !!slug,
    staleTime: 1000 * 60 * 5,
    initialData: () => {
      const allQueries = qc.getQueriesData({ queryKey: keys.locations.lists() });
      for (const [, data] of allQueries) {
        if (Array.isArray(data)) {
          const found = data.find((l) => l.slug === slug);
          if (found) return found;
        }
      }
    },
  });
}

export function useToggleLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => locationService.toggle(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.locations.all() });
      const previousData = qc.getQueriesData({ queryKey: keys.locations.all() });
      qc.setQueriesData({ queryKey: keys.locations.all() }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((l) => l.id === id ? { ...l, active: !l.active } : l);
      });
      return { previousData };
    },
    onError: (_err, _id, context) => {
      context?.previousData?.forEach(([queryKey, data]) => {
        qc.setQueryData(queryKey, data);
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.locations.all() });
    },
  });
}
