'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026), Favorites → Wishlist (pages 3-4): "Mijn Wishlist · 6 van 9", Delen + Beheren, a 3 x 3 grid of
 * nine slots, newest first. Beheren puts one × on every occupied tile, Klaar leaves it. Empty slots open Discover (a wish is only added on a
 * Gift page). An unavailable wish is marked "Niet beschikbaar" and stays removable / replaceable.
 */
import { useState } from 'react';
import Link from 'next/link';
import { Pencil, Share2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWishlistQuery, useRemoveWishItem, WISHLIST_MAX } from '@/hooks/useWishlist';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/shared/ErrorState';
import { WishTile, WishEmptySlot } from './WishTile';
import { WishlistShareSheet } from './WishlistShareSheet';

export function WishlistTab() {
  const { t } = useLocalization();
  const { data, isLoading, isError, refetch } = useWishlistQuery();
  const remove = useRemoveWishItem();
  const [manage, setManage] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const items = data?.items ?? [];
  const count = items.length;
  const empty = !isLoading && !isError && count === 0;
  const managing = manage && count > 0;

  const actionBtn = 'inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary disabled:text-muted-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <section className="mt-3" data-testid="wishlist-tab" aria-busy={isLoading}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-base font-bold text-foreground" data-testid="wishlist-count">{t('wl.count', 'My Wishlist · {n} of 9').replace('{n}', String(count))}</h2>
        <div className="flex items-center gap-3">
          <button type="button" className={actionBtn} onClick={() => setShareOpen(true)} disabled={isLoading || isError || count === 0} data-testid="wishlist-share-open">
            <Share2 className="size-4" aria-hidden="true" /> {t('wl.share', 'Share')}
          </button>
          <button type="button" className={actionBtn} onClick={() => setManage((m) => !m)} disabled={isLoading || isError || count === 0} aria-pressed={managing} data-testid="wishlist-manage">
            {managing ? t('wl.done', 'Done') : (<><Pencil className="size-4" aria-hidden="true" /> {t('wl.manage', 'Manage')}</>)}
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" aria-label={t('wl.loading', 'Loading…')}>
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      )}

      {isError && (
        <div>
          <ErrorState title={t('wl.load_error', 'Could not load your Wishlist')} message="" />
          <div className="flex justify-center"><Button variant="outline" className="rounded-full" onClick={() => refetch()}>{t('wl.retry', 'Try again')}</Button></div>
        </div>
      )}

      {empty && (
        <div className="mt-4 rounded-2xl bg-muted/60 px-4 py-4 text-center" data-testid="wishlist-empty">
          <p className="text-sm font-bold text-foreground">{t('wl.empty_title', 'No Gifts yet')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('wl.empty_text', 'Discover Gifts and add your wishes on the Gift page.')}</p>
          <Button className="mt-3 rounded-full" render={<Link href="/discover" />} nativeButton={false}>{t('wl.discover_gifts', 'Discover Gifts')}</Button>
        </div>
      )}

      {!isLoading && !isError && (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" data-testid="wishlist-grid">
          {items.slice(0, WISHLIST_MAX).map((item) => (
            <li key={item.id} className="min-w-0">
              <WishTile item={item} variant={managing ? 'manage' : 'link'} onRemove={() => remove(item.id)} />
            </li>
          ))}
          {Array.from({ length: Math.max(0, WISHLIST_MAX - count) }, (_, i) => (
            <li key={`slot-${i}`} className="min-w-0"><WishEmptySlot /></li>
          ))}
        </ul>
      )}

      <WishlistShareSheet open={shareOpen} onOpenChange={setShareOpen} share={data?.share} />
    </section>
  );
}
