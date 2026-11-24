import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giveTaxonomyService } from "@/services/giveTaxonomyService";

/** Give Admin (track 02) — TASK 1. Mirrors useMainCategories.js's own shape. */
export function useGiveTaxonomy() {
  return useQuery({
    queryKey: keys.giveTaxonomy.list(),
    queryFn: () => giveTaxonomyService.list(),
  });
}

export function useCreateGiveTaxonomyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => giveTaxonomyService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}

export function useUpdateGiveTaxonomyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => giveTaxonomyService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}

export function useToggleGiveTaxonomyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => giveTaxonomyService.toggle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}

export function useReorderGiveTaxonomyItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ group, ids }) => giveTaxonomyService.reorder(group, ids),
    // onSettled so a failed reorder also refetches and snaps back to server order
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}

export function useDeleteGiveTaxonomyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => giveTaxonomyService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}

/** Review #12 — move all Gifts of one wish to another (before archiving it). */
export function useReassignGiveWish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, toId }) => giveTaxonomyService.reassignWish(id, toId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.giveTaxonomy.all() });
    },
  });
}
