import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { cityService } from "@/services/cityService";

export function useCities(params = {}) {
  return useQuery({
    queryKey: keys.cities.list(params),
    queryFn: () => cityService.list(params),
  });
}

export function useCreateCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => cityService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cities.all() });
    },
  });
}

export function useUpdateCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => cityService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cities.all() });
    },
  });
}

export function useToggleCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => cityService.toggle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cities.all() });
    },
  });
}

export function useDeleteCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => cityService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cities.all() });
    },
  });
}
