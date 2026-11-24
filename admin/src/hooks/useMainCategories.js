import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { mainCategoryService } from "@/services/mainCategoryService";

export function useMainCategories() {
  return useQuery({
    queryKey: keys.mainCategories.list(),
    queryFn: () => mainCategoryService.list(),
  });
}

export function useCreateMainCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => mainCategoryService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mainCategories.all() });
    },
  });
}

export function useUpdateMainCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => mainCategoryService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mainCategories.all() });
    },
  });
}

export function useToggleMainCategory() {
  const qc = useQueryClient();
  return useMutation({
    // No optimistic flip here — the switch stays on its current, real
    // value (and is disabled by the caller while pending, spinner shown
    // instead) until the server confirms the new value, written directly
    // into cache below. Avoids racing an optimistic write against an
    // older in-flight list fetch, and avoids the flicker/stale-until-
    // refresh bug an invalidate-then-refetch caused here previously.
    mutationFn: (id) => mainCategoryService.toggle(id),
    onSuccess: (updated) => {
      qc.setQueriesData({ queryKey: keys.mainCategories.all() }, (old) =>
        Array.isArray(old) ? old.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)) : old
      );
    },
  });
}

export function useReorderMainCategories() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => mainCategoryService.reorder(ids),
    // onSettled so a failed reorder also refetches and snaps back to server order
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.mainCategories.all() });
    },
  });
}

export function useDeleteMainCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => mainCategoryService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mainCategories.all() });
    },
  });
}
