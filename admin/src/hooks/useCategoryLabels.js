import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { categoryLabelService } from "@/services/categoryLabelService";

export function useCategoryLabels(params = {}) {
  return useQuery({
    queryKey: keys.categoryLabels.list(params),
    queryFn: () => categoryLabelService.list(params),
  });
}

export function useCreateCategoryLabel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => categoryLabelService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.categoryLabels.all() });
    },
  });
}

export function useUpdateCategoryLabel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => categoryLabelService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.categoryLabels.all() });
    },
  });
}

export function useToggleCategoryLabel() {
  const qc = useQueryClient();
  return useMutation({
    // See useMainCategories.js:useToggleMainCategory's own comment — same
    // fix, same reasoning (no optimistic flip, write the server's
    // confirmed row directly into cache on success).
    mutationFn: (id) => categoryLabelService.toggle(id),
    onSuccess: (updated) => {
      qc.setQueriesData({ queryKey: keys.categoryLabels.all() }, (old) =>
        Array.isArray(old) ? old.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)) : old
      );
    },
  });
}

export function useReorderCategoryLabels() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => categoryLabelService.reorder(ids),
    // onSettled so a failed reorder also refetches and snaps back to server order
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.categoryLabels.all() });
    },
  });
}

export function useDeleteCategoryLabel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => categoryLabelService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.categoryLabels.all() });
    },
  });
}
