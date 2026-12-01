'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026), page 6: the shared Wishlist. Anonymous; a neutral page in the regular LG typography with the owner's
 * first name only and only the wishes that are available now (real business names and photos, live Surprise prices, Choice without an
 * amount). Two columns on phones; the whole card opens the existing Gift page (checkout and account rules unchanged). No owner controls,
 * empty slots or selected icons. A revoked or unknown link reads "Deze Wishlist is niet beschikbaar.".
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useSharedWishlist } from '@/hooks/useWishlist';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { WishTile } from './WishTile';

function Shell({ children }) {
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5">
        <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex"><BrandLogo width="112px" /></Link>
        {children}
      </div>
    </main>
  );
}

export function SharedWishlistScreen() {
  const { token } = useParams();
  const { t } = useLocalization();
  const { data, isLoading, isError } = useSharedWishlist(token);

  if (isLoading) {
    return (
      <Shell>
        <div className="mt-6 space-y-3" data-testid="shared-wishlist-loading" aria-label={t('wl.loading', 'Loading…')}>
          <Skeleton className="h-7 w-2/3" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
        </div>
      </Shell>
    );
  }
  if (isError || !data) {
    return (
      <Shell>
        <div className="mt-16 flex flex-col items-center gap-4 text-center" data-testid="shared-wishlist-unavailable">
          <h1 className="text-lg font-bold">{t('wl.pub.unavailable', 'This Wishlist is unavailable.')}</h1>
          <Button className="rounded-full" render={<Link href="/discover" />} nativeButton={false}>{t('wl.pub.discover', 'Discover Gifts')}</Button>
        </div>
      </Shell>
    );
  }
  const name = data.first_name;
  const items = data.items ?? [];
  return (
    <Shell>
      <header className="mt-5" data-testid="shared-wishlist-header">
        <h1 className="text-2xl font-extrabold leading-tight">{name ? t('wl.pub.title', 'What {name} would love').replace('{name}', name) : t('wl.pub.title_anon', 'A LocalGifts Wishlist')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{name ? t('wl.pub.text', 'Discover the Gifts {name} would love to receive.').replace('{name}', name) : t('wl.pub.text_anon', 'Discover the Gifts on this Wishlist.')}</p>
      </header>
      {items.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-4 text-center" data-testid="shared-wishlist-empty">
          <p className="text-base font-bold">{t('wl.pub.empty', 'No Gifts yet')}</p>
          <Button className="rounded-full" render={<Link href="/discover" />} nativeButton={false}>{t('wl.pub.discover', 'Discover Gifts')}</Button>
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="shared-wishlist-grid">
          {items.map((item) => (
            <li key={`${item.kind}:${item.gift_id}`} className="min-w-0">
              <WishTile item={item} variant="link" showUnavailable={false} imageSizes="(min-width: 640px) 240px, 50vw" />
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
