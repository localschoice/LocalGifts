import { useMemo } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { likesService } from "../services/likesService";
import { useMe } from "./useAuth";

/**
 * Global "which locations/deals has the current user liked" lookup — fetched once
 * per session, same pattern as useMe(). Returns Sets for O(1) membership checks
 * from card components instead of each card owning its own local favorite state.
 */
export function useLikedIds() {
  const { data: me } = useMe();
  const isLoggedIn = !!me;

  const { data } = useQuery({
    queryKey: keys.likes.ids(),
    queryFn: () => likesService.listIds(),
    enabled: isLoggedIn,
    staleTime: 60 * 1000,
  });

  return useMemo(
    () => ({
      locationIds: new Set(data?.location_ids ?? []),
      dealIds: new Set(data?.deal_ids ?? []),
    }),
    [data],
  );
}

/** Hydrated list of everything the current user liked — for the Likes settings page. */
export function useLikes(type) {
  const { data: me } = useMe();
  const isLoggedIn = !!me;

  return useQuery({
    queryKey: keys.likes.list(type),
    queryFn: () => likesService.list(type),
    enabled: isLoggedIn,
  });
}

export function useToggleLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ entityType, entityId, liked }) =>
      liked ? likesService.remove(entityType, entityId) : likesService.create(entityType, entityId),
    onMutate: async ({ entityType, entityId, liked }) => {
      await qc.cancelQueries({ queryKey: keys.likes.ids() });
      const previous = qc.getQueryData(keys.likes.ids());
      qc.setQueryData(keys.likes.ids(), (old) => {
        const field = entityType === "location" ? "location_ids" : "deal_ids";
        const current = old?.[field] ?? [];
        const next = liked ? current.filter((id) => id !== entityId) : [...current, entityId];
        return { location_ids: old?.location_ids ?? [], deal_ids: old?.deal_ids ?? [], [field]: next };
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(keys.likes.ids(), context.previous);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.likes.all() });
    },
  });
}
