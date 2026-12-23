'use client';

/**
 * Likes & Wishlist V3 FINAL (client package 1 Dec 2026).
 *   - Wishlist state per Gift page comes from the liked-ids query (`wish_*` identities ride along with the Like ids), so the Gift page,
 *     every heart and the Favorites list read one cache. Choice = one wish per business (all its Choice pages show the same state),
 *     Surprise = one wish per Gift id.
 *   - Adding a wish also likes its source Gift (server-side, same transaction); removing keeps the Like.
 *   - Success toasts only after the server confirmed; a failure restores the previous state and shows "Opslaan mislukt. Probeer opnieuw.".
 *   - Signed-out: the existing sign-in, then the Gift page finishes the add (sessionStorage marker, one attempt).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { useLikedIdsQuery } from '@/hooks/useFavorites';
import { useWishlistUiStore } from '@/stores/wishlistUiStore';

export const WISHLIST_MAX = 9;
export const PENDING_WISH_KEY = 'lg-pending-wish';

export const wishKindOf = (gift) => (gift?.type === 'offer' ? 'surprise' : 'choice');

/** Is this Gift (page) on the Wishlist, given the liked-ids identities? */
export function isGiftWished(ids, gift) {
  if (!ids || !gift) return false;
  if (wishKindOf(gift) === 'surprise') return (ids.wish_surprise_gift_ids ?? []).includes(gift.id);
  const loc = gift.location?.id ?? gift.location_id;
  return !!loc && (ids.wish_choice_location_ids ?? []).includes(loc);
}

export function useWishlistQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['wishlist'],
    queryFn: () => lgCustomerApi.wishlist().then((res) => res.data),
    enabled: !!session,
    staleTime: 15_000,
  });
}

/** Invalidate everything a wish change touches: the list, the identities / Like ids and the Favorites Gift list. */
export function invalidateWishCaches(queryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['wishlist'] }),
    queryClient.invalidateQueries({ queryKey: ['liked-ids'] }),
    queryClient.invalidateQueries({ queryKey: ['favorites', 'gift'] }),
  ]);
}

function withIdentity(old, gift, on) {
  const cur = old ?? { gift_ids: [], location_ids: [] };
  const kind = wishKindOf(gift);
  const loc = gift.location?.id ?? gift.location_id;
  const edit = (list = [], value) => (on ? [...new Set([...list, value])] : list.filter((x) => x !== value));
  const next = { ...cur };
  if (kind === 'surprise') next.wish_surprise_gift_ids = edit(cur.wish_surprise_gift_ids, gift.id);
  else if (loc) next.wish_choice_location_ids = edit(cur.wish_choice_location_ids, loc);
  if (on) {
    next.wish_source_gift_ids = edit(cur.wish_source_gift_ids, gift.id);
    next.gift_ids = edit(cur.gift_ids, gift.id); // adding a wish likes its source Gift
  }
  return next;
}

const tileOf = (gift, locale) => ({
  gift_id: gift.id,
  kind: wishKindOf(gift),
  title: wishKindOf(gift) === 'surprise'
    ? (locale === 'nl' ? gift.title_nl || gift.title_en : gift.title_en || gift.title_nl)
    : (gift.location?.name ?? (gift.title_nl || gift.title_en)),
  image_url: gift.image_url || gift.images?.[0] || gift.location?.images?.[0] || null,
  price_cents: wishKindOf(gift) === 'surprise' ? gift.price_cents : null,
});

/**
 * The Gift page's gift-box toggle. `options` (all optional, the regular page passes none): `addedText` / `removedText` replace the toast
 * copy, `undoLabel` adds an Undo action to those toasts, `signInPath` = the page to come back to after signing in (the Kids Gift page).
 */
export function useGiftWish(gift, options = {}) {
  const { addedText, removedText, undoLabel, signInPath } = options;
  const undoRef = useRef(null);
  const { session } = useCustomerAuth();
  const { t, locale } = useLocalization();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: ids } = useLikedIdsQuery();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const isWished = !!session && isGiftWished(ids, gift);

  const add = useCallback(async () => {
    if (!gift || busy.current) return;
    busy.current = true;
    setPending(true);
    const previous = queryClient.getQueryData(['liked-ids']);
    queryClient.setQueryData(['liked-ids'], (old) => withIdentity(old, gift, true));
    try {
      await lgCustomerApi.addWish(gift.id);
      toast.success(addedText ?? t('wl.toast.wished', 'Added to your Wishlist'), undoLabel ? { action: { label: undoLabel, onClick: () => undoRef.current?.('remove') } } : undefined);
      await invalidateWishCaches(queryClient);
    } catch (err) {
      queryClient.setQueryData(['liked-ids'], previous);
      const data = err?.response?.data;
      if (err?.response?.status === 409 && data?.error === 'wishlist_full') {
        useWishlistUiStore.getState().openFull({ incoming: tileOf(gift, locale), items: data.wishlist?.items ?? [] });
      } else {
        toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [gift, queryClient, t, locale, addedText, undoLabel]);

  const remove = useCallback(async () => {
    if (!gift || busy.current) return;
    busy.current = true;
    setPending(true);
    const previous = queryClient.getQueryData(['liked-ids']);
    queryClient.setQueryData(['liked-ids'], (old) => withIdentity(old, gift, false));
    try {
      await lgCustomerApi.removeWishForGift(gift.id);
      toast.success(removedText ?? t('wl.toast.unwished', 'Removed from your Wishlist'), undoLabel ? { action: { label: undoLabel, onClick: () => undoRef.current?.('add') } } : undefined);
      await invalidateWishCaches(queryClient);
    } catch {
      queryClient.setQueryData(['liked-ids'], previous);
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [gift, queryClient, t, removedText, undoLabel]);
  useEffect(() => {
    undoRef.current = (what) => (what === 'add' ? add() : remove());
  }, [add, remove]);

  const toggle = useCallback(() => {
    if (!gift) return;
    if (!session) {
      try { window.sessionStorage.setItem(PENDING_WISH_KEY, gift.id); } catch { /* storage blocked: the add is simply not resumed */ }
      router.push(`/sign-in?next=${encodeURIComponent(signInPath ?? `/gift/${gift.id}`)}`);
      return;
    }
    if (isWished) remove(); else add();
  }, [gift, session, isWished, add, remove, router, signInPath]);

  // Login resume: back on this Gift page with a session, finish the add the visitor asked for (once).
  useEffect(() => {
    if (!session || !gift || ids === undefined) return;
    let marker = null;
    try { marker = window.sessionStorage.getItem(PENDING_WISH_KEY); } catch { return; }
    if (marker !== gift.id) return;
    try { window.sessionStorage.removeItem(PENDING_WISH_KEY); } catch { /* ignore */ }
    if (!isGiftWished(ids, gift)) add();
  }, [session, gift, ids, add]);

  return { isWished, toggle, pending };
}

/** Replace sheet confirm: atomic server-side replace; the replaced wish keeps its Like. */
export function useReplaceWish() {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  return async (giftId, replaceItemId) => {
    try {
      await lgCustomerApi.addWish(giftId, replaceItemId);
      toast.success(t('wl.toast.wished', 'Added to your Wishlist'));
      await invalidateWishCaches(queryClient);
      return true;
    } catch {
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
      await invalidateWishCaches(queryClient);
      return false;
    }
  };
}

/** Manage: remove one wish (optimistic, restored on failure). */
export function useRemoveWishItem() {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  return async (itemId) => {
    const previous = queryClient.getQueryData(['wishlist']);
    queryClient.setQueryData(['wishlist'], (old) => (old ? { ...old, items: old.items.filter((i) => i.id !== itemId), count: Math.max(0, (old.count ?? 1) - 1) } : old));
    try {
      await lgCustomerApi.removeWishItem(itemId);
      toast.success(t('wl.toast.unwished', 'Removed from your Wishlist'));
      await invalidateWishCaches(queryClient);
      return true;
    } catch {
      queryClient.setQueryData(['wishlist'], previous);
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
      return false;
    }
  };
}

/** "Uit beide verwijderen": linked wish(es) + the Like, then every cache refreshes. */
export function useUnlikeWithWishes() {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  return async (giftId) => {
    try {
      await lgCustomerApi.unlikeWithWishes(giftId);
      queryClient.setQueryData(['favorites', 'gift'], (old) => (old ? { ...old, items: (old.items ?? []).filter((i) => i.entity_id !== giftId), total_count: Math.max(0, (old.total_count ?? 1) - 1) } : old));
      toast.success(t('wl.toast.unliked', 'Removed from your Favorites'));
      await invalidateWishCaches(queryClient);
      return true;
    } catch {
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
      return false;
    }
  };
}

export const sharedWishlistPath = (token) => `/wishlist/${token}`;

/** The public, anonymous shared Wishlist. */
export function useSharedWishlist(token) {
  return useQuery({
    queryKey: ['wishlist-shared', token],
    queryFn: () => lgCustomerApi.sharedWishlist(token).then((res) => res.data),
    enabled: !!token,
    retry: (count, err) => err?.response?.status !== 404 && count < 2,
    staleTime: 0,
    gcTime: 0,
  });
}
