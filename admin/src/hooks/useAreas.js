import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { areaService } from "@/services/areaService";

export function useAreas() {
  return useQuery({
    queryKey: keys.areas.list(),
    queryFn: () => areaService.list(),
  });
}

export function useCreateArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => areaService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.areas.all() });
    },
  });
}

export function useUpdateArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => areaService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.areas.all() });
    },
  });
}

export function useToggleArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => areaService.toggle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.areas.all() });
    },
  });
}

export function useDeleteArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => areaService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.areas.all() });
    },
  });
}
