'use client';

/**
 * Give Home V15 "Alle momenten": every ACTIVE occasion in Admin order (three at launch), each opening the same reusable occasion page.
 * Opened from the title + arrow of the hero's "Binnenkort iets te vieren?" widget.
 */
import Link from 'next/link';
import Image from 'next/image';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { ChevronLeft, ChevronRight, Gift as GiftIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useOccasionPagesQuery } from '@/hooks/useOccasionPages';
import { countdownText, occasionHref, pick, safeImage } from '@/lib/occasionPages';

export function AllMomentsScreen() {
  const { t, locale } = useLocalization();
  const router = useWorldRouter();
  const { data: occasions = [], isLoading, isError, refetch } = useOccasionPagesQuery();
  const back = () => (typeof window !== 'undefined' && window.history.length > 1 ? router.back() : router.push('/give'));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-1 lg:px-8 lg:pb-16" data-testid="all-moments">
      <div className="flex items-center gap-1.5 pb-1 pt-2">
        <button type="button" onClick={back} aria-label={t('occasions.back', 'Back')} className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
        <h1 className="text-[22px] font-extrabold tracking-tight text-navy lg:text-3xl">{t('occasions.all_title', 'All moments')}</h1>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t('occasions.all_sub', '')}</p>

      {isLoading && <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>}
      {isError && <ErrorState message={t('occasions.error', 'This page could not be loaded.')} onRetry={() => refetch()} />}
      {!isLoading && !isError && occasions.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/50 px-6 py-12 text-center" data-testid="all-moments-empty">
          <GiftIcon className="size-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <Link href="/discover" className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">{t('occasions.empty_cta', 'Discover all gifts')}</Link>
        </div>
      )}
      <ul className="space-y-3">
        {occasions.map((o) => {
          const img = safeImage(o.tile_image_url);
          const days = countdownText(o.countdown_days, t);
          return (
            <li key={o.key}>
              <Link href={occasionHref(o.key)} className="group flex min-h-24 items-center gap-4 rounded-2xl bg-background p-2.5 pr-4 shadow-sm ring-1 ring-black/10 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid={`all-moments-${o.key}`}>
                <span className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-red-50">
                  {img && <Image src={img} alt="" fill sizes="80px" className="object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-extrabold tracking-tight text-navy">{pick(o.tile_label, locale)}</span>
                  <span className="block truncate text-[13.5px] text-muted-foreground">{pick(o.title, locale)}</span>
                  {days && <span className="block text-[12.5px] font-bold text-primary">{days}</span>}
                </span>
                <ChevronRight className="size-5 shrink-0 text-navy transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
