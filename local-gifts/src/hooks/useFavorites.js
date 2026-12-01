'use client';

/**
 * TASK 23 — the on-card heart affordance. Spec §5: "Favorites updates
 * optimistically but must reconcile with server result for signed-in
 * users" + "Guest favorites may be local-only until account creation/
 * sign-in." Signed-in and guest paths are genuinely different mechanisms
 * (real API vs. local store), unified behind one hook so card components
 * don't need to know which.
 *
 * Bulk-fetches `/api/likes/ids` ONCE per Discover session when signed in
 * (not one API call per card) — `useLikedIdsQuery` below, consumed by every
 * card via `useIsFavorited`. Guest favorites read `useGuestFavoritesStore`
 * directly (no network at all).
 *
 * TASK 29 — added `useFavoritesQuery(type)` for the Favorites list screens,
 * and extended `useFavoriteToggle` to also invalidate `['favorites']`
 * queries after each toggle. This is a harmless no-op when no Favorites
 * list is mounted (no active queries to invalidate), but correctly removes
 * the card from the Favorites list when a toggle happens there without
 * requiring a manual refresh — the "different query" list-sync problem the
 * task brief specifically called out.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { useGuestFavoritesStore } from '@/stores/guestFavoritesStore';
import { useFavoriteSheetStore } from '@/stores/favoriteSheetStore';
import { useWishlistUiStore } from '@/stores/wishlistUiStore';
import { useLocalization } from '@/providers/LocalizationProvider';

// In-flight concurrency set to guard against rapid double-clicks and race conditions
const inFlightToggles = new Set();

export function useLikedIdsQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['liked-ids'],
    queryFn: () => lgCustomerApi.listLikedIds().then((res) => res.data),
    enabled: !!session,
    staleTime: 30_000,
  });
}

/**
 * TASK 29 — the Favorites list query. `type` is 'gift' or 'location'.
 */
export function useFavoritesQuery(type) {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['favorites', type],
    queryFn: () => lgCustomerApi.listLikes(type).then((res) => res.data),
    enabled: !!session,
    staleTime: 30_000,
  });
}

/**
 * `targetType` is 'gift' or 'location'.
 * Includes in-flight concurrency guard, optimistic count sync, clean rollbacks,
 * and user-visible toast notifications on network drop or API errors.
 */
export function useFavoriteToggle(targetType, targetId) {
  // Likes & Wishlist V3 (1 Dec 2026): unliking a Gift that is the source of a wish asks "Ook uit je Wishlist verwijderen?" first
  // (WishlistDialogs.jsx; cancel changes nothing); an unlike confirms with "Verwijderd uit je Favorieten" once the server removed it.
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  const queryClient = useQueryClient();
  const { data: likedIds } = useLikedIdsQuery();
  const guestStore = useGuestFavoritesStore();
  const [isPending, setIsPending] = useState(false);

  // Also counts the Favorites list cache, so a heart on the Favorites screen is
  // always an unsave even before the liked-ids query has loaded.
  const inFavoritesList = (queryClient.getQueryData(['favorites', targetType])?.items ?? []).some((i) => i.entity_id === targetId);
  const isFavorited = session
    ? ((targetType === 'gift' ? likedIds?.gift_ids : likedIds?.location_ids)?.includes(targetId) ?? false) || inFavoritesList
    : guestStore.isFavorited(targetType, targetId);

  async function toggle() {
    const toggleKey = `${targetType}:${targetId}`;

    // Concurrency / rapid double-click guard: drop duplicate calls while mutation is in-flight
    if (inFlightToggles.has(toggleKey)) {
      return;
    }

    // Review #10 - tapping the heart on a Gift that is not saved yet opens the
    // "who / which occasion is it for" sheet instead of saving blindly. Places
    // (and un-saving) stay a single tap.
    if (targetType === 'gift' && !isFavorited) {
      useFavoriteSheetStore.getState().open({ type: 'gift', id: targetId, mode: 'create' });
      return;
    }

    if (!session) {
      guestStore.toggle(targetType, targetId);
      if (isFavorited) toast.success(t('wl.toast.unliked', 'Removed from your Favorites'));
      return;
    }

    if (targetType === 'gift' && isFavorited && (likedIds?.wish_source_gift_ids ?? []).includes(targetId)) {
      useWishlistUiStore.getState().openUnlike({ giftId: targetId });
      return;
    }

    inFlightToggles.add(toggleKey);
    setIsPending(true);

    const key = targetType === 'gift' ? 'gift_ids' : 'location_ids';
    const previous = queryClient.getQueryData(['liked-ids']);
    const currentlyFavorited = isFavorited || (previous?.[key]?.includes(targetId) ?? false);

    // Optimistic update — flip the cached liked-ids set immediately
    queryClient.setQueryData(['liked-ids'], (old) => {
      const fallback = { gift_ids: [], location_ids: [] };
      const current = old ?? fallback;
      const set = new Set(current[key] ?? []);
      if (currentlyFavorited) {
        set.delete(targetId);
      } else {
        set.add(targetId);
      }
      return { ...current, [key]: [...set] };
    });

    // Optimistically sync Favorites list count & items
    const favKey = ['favorites', targetType];
    const previousFavList = queryClient.getQueryData(favKey);
    if (previousFavList) {
      queryClient.setQueryData(favKey, (old) => {
        if (!old) return old;
        if (currentlyFavorited) {
          const filtered = (old.items ?? []).filter((item) => item.entity_id !== targetId);
          return {
            ...old,
            items: filtered,
            total_count: Math.max(0, (old.total_count ?? 1) - 1),
          };
        } else {
          return {
            ...old,
            total_count: (old.total_count ?? 0) + 1,
          };
        }
      });
    }

    try {
      if (currentlyFavorited) {
        await lgCustomerApi.unlike(targetType, targetId);
      } else {
        await lgCustomerApi.like(targetType, targetId);
      }
      // Reconcile both caches with real server result
      queryClient.invalidateQueries({ queryKey: ['liked-ids'] });
      queryClient.invalidateQueries({ queryKey: ['favorites', targetType] });
      toast.success(currentlyFavorited ? t('wl.toast.unliked', 'Removed from your Favorites') : t('wl.toast.liked', 'Added to your Favorites'));
    } catch (err) {
      // Graceful error recovery: roll back optimistic state cleanly
      queryClient.setQueryData(['liked-ids'], previous);
      if (previousFavList !== undefined) {
        queryClient.setQueryData(favKey, previousFavList);
      }

      toast.error(t('wl.toast.failed', 'Could not save. Please try again.')); // V3: one NL / EN failure message (was English only)
      throw err;
    } finally {
      inFlightToggles.delete(toggleKey);
      setIsPending(false);
    }
  }

  return { isFavorited, toggle, isPending };
}


/**
 * Review #10 - save a Gift with an optional person / occasion link (called by
 * the save sheet), or change the link of an already saved favorite.
 * Signed-in: real API with an optimistic liked-ids update; guest: local store.
 */
export function useSaveFavorite() {
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  const queryClient = useQueryClient();
  const guestStore = useGuestFavoritesStore();

  async function save(targetType, targetId, meta = {}, { edit = false } = {}) {
    if (!session) {
      guestStore.save(targetType, targetId, meta);
      return;
    }
    const key = targetType === 'gift' ? 'gift_ids' : 'location_ids';
    const previous = queryClient.getQueryData(['liked-ids']);
    if (!edit) {
      queryClient.setQueryData(['liked-ids'], (old) => {
        const current = old ?? { gift_ids: [], location_ids: [] };
        return { ...current, [key]: [...new Set([...(current[key] ?? []), targetId])] };
      });
    }
    try {
      if (edit) await lgCustomerApi.updateLike(targetType, targetId, meta);
      else await lgCustomerApi.like(targetType, targetId, meta);
      queryClient.invalidateQueries({ queryKey: ['liked-ids'] });
      queryClient.invalidateQueries({ queryKey: ['favorites', targetType] });
    } catch (err) {
      queryClient.setQueryData(['liked-ids'], previous);
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
      throw err;
    }
  }

  return { save };
}
