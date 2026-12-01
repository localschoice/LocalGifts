'use client';

/**
 * Shoppable collection page (brief 1 Dec 2026, #10 + reference p.19). A compact photo banner (title, short description, back + share
 * only), the real count ("6 cadeaus beschikbaar"), the shared Ontdek location / distance pill (opens the same location sheet) and Sort —
 * no filters. The Gift cards are the Ontdek GiftCards; the list comes from GET /api/lg/collections/:slug, which runs the Discover listing
 * on just this collection's LIVE Gifts, so location, distance and sorting behave exactly as on Ontdek. "Aanbevolen" = Admin's order.
 * Buying goes through the normal Gift page / purchase flow.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpDown, ChevronDown, MapPin, PackageSearch, Share } from 'lucide-react';
import { toast } from 'sonner';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { selectionParams } from '@/lib/regionSelection';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftCard } from '@/components/discover/GiftCard';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

const SORTS = ['recommended', 'nearest', 'price_asc', 'price_desc', 'newest', 'name_asc'];
const SORT_LABELS = { recommended: 'Recommended', nearest: 'Nearest', price_asc: 'Price: low to high', price_desc: 'Price: high to low', newest: 'Newest', name_asc: 'A–Z' };
const GRID_COLS = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-5';
const pill = 'flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function SortMenu({ value, onChange, t }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open} className={`${pill} ${value !== 'recommended' ? 'border-primary text-primary' : ''}`} data-testid="collection-sort">
        <ArrowUpDown className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{value !== 'recommended' ? t(`discover.sort.${value}`, SORT_LABELS[value]) : t('discover.sort', 'Sort')}</span>
      </button>
      {open && (
        <ul role="listbox" aria-label={t('discover.sort', 'Sort')} className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-xl border border-border bg-background py-1 shadow-xl" data-testid="collection-sort-menu">
          {SORTS.map((s) => (
            <li key={s} role="option" aria-selected={value === s}>
              <button type="button" onClick={() => { onChange(s); setOpen(false); }} className={`w-full px-4 py-2.5 text-left text-sm hover:bg-muted ${value === s ? 'font-semibold text-primary' : 'text-foreground'}`} data-testid={`collection-sort-${s}`}>
                {t(`discover.sort.${s}`, SORT_LABELS[s])}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CollectionScreen({ slug }) {
  const { t, locale } = useLocalization();
  const router = useRouter();
  useEnsureDefaultReferenceLocation();
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const radiusKm = useDiscoverStore((s) => s.radiusKm);
  const [sort, setSort] = useState('recommended');
  const params = {
    sort,
    lat: referencePoint?.lat ?? undefined,
    lng: referencePoint?.lng ?? undefined,
    radius_km: referencePoint ? (radiusKm ?? undefined) : undefined,
    ...selectionParams(referencePoint),
    limit: 100,
  };
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['collection', slug, params],
    queryFn: () => lgCustomerApi.collection(slug, params).then((r) => r.data),
    placeholderData: (prev) => prev,
    retry: (n, e) => e?.response?.status !== 404 && n < 2,
  });
  const pick = (v) => (locale === 'nl' ? v?.nl || v?.en : v?.en || v?.nl) || '';
  const collection = data?.collection;
  const gifts = data?.gifts ?? [];
  const total = data?.total ?? 0;
  const notFound = isError && error?.response?.status === 404;
  const locationLabel = referencePoint && radiusKm != null
    ? t('collection.within_km', 'Within {km} km').replace('{km}', String(radiusKm))
    : referencePoint?.label ?? t('discover.set_location', 'Set location');
  // The visitor's location / distance narrows the list: only then is "adjust location" the way out of an empty page.
  const narrowedByLocation = Boolean(referencePoint) && (radiusKm != null || Object.keys(selectionParams(referencePoint)).length > 0);

  async function share() {
    const url = window.location.href;
    const title = pick(collection?.name);
    try {
      if (navigator.share) { await navigator.share({ title, text: pick(collection?.description) || title, url }); return; }
      await navigator.clipboard.writeText(url);
      toast.success(t('collection.copied', 'Link copied'));
    } catch { /* share sheet dismissed */ }
  }
  function back() {
    if (window.history.length > 1) router.back();
    else router.push('/discover');
  }

  if (notFound) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-20 text-center" data-testid="collection-not-found">
        <PackageSearch className="size-10 text-primary" aria-hidden="true" />
        <h1 className="text-lg font-bold">{t('collection.not_found_title', 'This collection is not available')}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{t('collection.not_found_body', 'It may have ended. Discover more local gifts.')}</p>
        <Button asChild className="mt-1 rounded-full px-6"><Link href="/discover">{t('collection.to_discover', 'Go to Discover')}</Link></Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 pb-24 lg:px-4 lg:pt-4" data-testid="collection-page">
      {/* Compact photo banner (~20% lower than the earlier design): title + short description as live text, back + share only. */}
      <section className="theme-light relative h-[150px] overflow-hidden bg-neutral-800 sm:h-[170px] lg:h-[200px] lg:rounded-2xl" data-testid="collection-banner">
        {collection?.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element -- Admin-chosen cover photo from storage
          <img src={collection.cover_url} alt="" className="absolute inset-0 size-full object-cover" data-testid="collection-cover" />
        )}
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/10" />
        <button type="button" onClick={back} aria-label={t('collection.back', 'Back')} className="absolute left-3 top-3 flex size-9 items-center justify-center rounded-full bg-white text-[#101622] shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" data-testid="collection-back">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <button type="button" onClick={share} aria-label={t('collection.share', 'Share')} className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-white text-[#101622] shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" data-testid="collection-share">
          <Share className="size-[18px]" aria-hidden="true" />
        </button>
        <div className="absolute inset-x-0 bottom-0 px-4 pb-3 text-white [text-shadow:0_1px_3px_rgba(0,0,0,.45)]">
          {collection ? (
            <>
              <h1 className="truncate text-[26px] font-extrabold leading-tight lg:text-3xl" data-testid="collection-title">{pick(collection.name)}</h1>
              {pick(collection.description) && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-white/95" data-testid="collection-description">{pick(collection.description)}</p>}
            </>
          ) : <Skeleton className="h-7 w-2/3 rounded-full bg-white/30" />}
        </div>
      </section>

      <div className="flex flex-col gap-2 px-4 lg:flex-row lg:items-center lg:justify-between lg:px-0">
        <p className="text-[15px] font-semibold text-foreground" aria-live="polite" data-testid="collection-count">
          {data ? (total === 1 ? t('collection.count_one', '1 gift available') : t('collection.count_other', '{n} gifts available').replace('{n}', String(total))) : ' '}
        </p>
        <div className="flex items-center gap-2">
          <Link href="/discover/location" scroll={false} className={pill} data-testid="collection-location">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{locationLabel}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
          <SortMenu value={sort} onChange={setSort} t={t} />
        </div>
      </div>

      {isLoading && !data ? (
        <div className={`${GRID_COLS} px-4 lg:px-0`}>
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl" />)}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
          <p className="text-sm text-muted-foreground">{t('collection.error', 'The gifts could not be loaded. Please try again.')}</p>
          <Button variant="outline" className="rounded-full" onClick={() => refetch()}>{t('collection.retry', 'Try again')}</Button>
        </div>
      ) : gifts.length ? (
        <ul className={`${GRID_COLS} px-4 lg:px-0`} data-testid="collection-grid">
          {gifts.map((g) => <li key={g.id} data-testid="collection-gift" data-gift-id={g.id}><GiftCard gift={g} /></li>)}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center" role="status" data-testid="collection-empty" data-reason={narrowedByLocation ? 'location' : 'none'}>
          <div className="flex size-16 items-center justify-center rounded-full bg-accent"><PackageSearch className="size-8 text-primary" aria-hidden="true" /></div>
          {narrowedByLocation ? (
            <>
              <p className="text-base font-bold">{t('collection.empty_distance_title', 'No gifts within this distance')}</p>
              <p className="max-w-sm text-sm text-muted-foreground">{t('collection.empty_distance_body', 'Choose a larger distance or another location to see the gifts in this collection.')}</p>
              <Button asChild className="mt-1 rounded-full px-6"><Link href="/discover/location" scroll={false} data-testid="collection-adjust-location">{t('collection.adjust_location', 'Adjust location or distance')}</Link></Button>
            </>
          ) : (
            <>
              <p className="text-base font-bold">{t('collection.empty_title', 'No gifts available right now')}</p>
              <p className="max-w-sm text-sm text-muted-foreground">{t('collection.empty_body', 'Take a look at Discover for more local gifts.')}</p>
              <Button asChild variant="outline" className="mt-1 rounded-full px-6"><Link href="/discover">{t('collection.to_discover', 'Go to Discover')}</Link></Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
