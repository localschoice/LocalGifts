import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { locationService } from "@/services/locationService";

export function useLocations(params = {}, options = {}) {
  return useQuery({
    queryKey: keys.locations.list(params),
    queryFn: () => locationService.list(params),
    ...options,
  });
}

export function useLocation(id) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.locations.detail(id),
    queryFn: () => locationService.list().then((list) => {
      const found = list?.find((l) => l.id === id);
      if (!found) throw new Error("Location not found");
      return found;
    }),
    enabled: !!id,
    // Seed from list cache if available so the detail page renders instantly
    initialData: () => {
      const allQueries = qc.getQueriesData({ queryKey: keys.locations.lists() });
      for (const [, data] of allQueries) {
        if (Array.isArray(data)) {
          const found = data.find((l) => l.id === id);
          if (found) return found;
        }
      }
      return undefined;
    },
  });
}

export function useCreateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => locationService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.locations.all() });
    },
  });
}

export function useUpdateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => locationService.update(id, data),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
      qc.invalidateQueries({ queryKey: keys.locations.lists() });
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

export function useUploadLocationImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }) => locationService.uploadImage(id, file),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useDeleteLocationImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, url }) => locationService.deleteImage(id, url),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useLocationDeals(locationId) {
  return useQuery({
    queryKey: keys.locations.deals(locationId),
    queryFn: () => locationService.listDeals(locationId),
    enabled: !!locationId,
  });
}

export function useCreateDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => locationService.createDeal(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.locations.deals(locationId) });
    },
  });
}

export function useUpdateDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId, data }) =>
      locationService.updateDeal(locationId, dealId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.locations.deals(locationId) });
    },
  });
}

export function useUploadDealImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId, file }) =>
      locationService.uploadDealImage(locationId, dealId, file),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.locations.deals(locationId) });
    },
  });
}

export function useDeleteDealImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId }) =>
      locationService.deleteDealImage(locationId, dealId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.locations.deals(locationId) });
    },
  });
}

export function useUploadMenuImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }) => locationService.uploadMenuImage(id, file),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useDeleteMenuImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, url }) => locationService.deleteMenuImage(id, url),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useUploadMenuPdf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }) => locationService.uploadMenuPdf(id, file),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useDeleteMenuPdf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => locationService.deleteMenuPdf(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useSetMenuLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, url }) => locationService.setMenuLink(id, url),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useDeleteMenuLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => locationService.deleteMenuLink(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: keys.locations.detail(id) });
    },
  });
}

export function useToggleDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId }) =>
      locationService.toggleDeal(locationId, dealId),
    onMutate: async ({ locationId, dealId }) => {
      await qc.cancelQueries({ queryKey: keys.locations.deals(locationId) });
      const previous = qc.getQueryData(keys.locations.deals(locationId));
      qc.setQueryData(keys.locations.deals(locationId), (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((d) => d.id === dealId ? { ...d, active: !d.active } : d);
      });
      return { previous };
    },
    onError: (_err, { locationId }, context) => {
      if (context?.previous) {
        qc.setQueryData(keys.locations.deals(locationId), context.previous);
      }
    },
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.locations.deals(locationId) });
    },
  });
}
