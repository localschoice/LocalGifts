'use client';

/**
 * Give Home V15: ONE reusable occasion page (Kerst, Verjaardag, Bedankje, and any occasion Admin adds later), matching the approved
 * Discover pattern: title row with back -> compact photographic banner with native HTML text -> category chips -> sorting + result count
 * -> the existing GiftCard grid. Only the occasion's Admin-linked Gifts that pass the existing Discover eligibility are returned by the
 * API; "Meest relevant" is Admin's manual order for this page only (Give matching and Discover ranking are untouched).
 * States: loading skeleton, error + retry, unknown/inactive occasion, empty, missing banner (neutral header, no broken image / gap).
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { ChevronLeft, ArrowUpDown, Gift as GiftIcon, CalendarDays } from 'lucide-react';
import { GiftCard } from '@/components/discover/GiftCard';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useOccasionPageQuery } from '@/hooks/useOccasionPages';
import { useBrowsableCategories } from '@/hooks/useMainCategories';
import { countdownText, pick, safeImage } from '@/lib/occasionPages';
import { cn } from '@/lib/utils';
import { THEME_CALENDAR_V3, THEME_POSITION, resultsThemeImage } from '@/lib/themeBanners';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4';
const SORTS = ['relevant', 'price_asc', 'price_desc', 'newest'];
const SORT_FALLBACK = { relevant: 'Most relevant', price_asc: 'Price: low to high', price_desc: 'Price: high to low', newest: 'Newest' };

function sortGifts(gifts, sort) {
  const list = [...gifts];
  if (sort === 'price_asc') list.sort((a, b) => (a.price_cents ?? 0) - (b.price_cents ?? 0) || a.occasion_order - b.occasion_order);
  else if (sort === 'price_desc') list.sort((a, b) => (b.price_cents ?? 0) - (a.price_cents ?? 0) || a.occasion_order - b.occasion_order);
  else if (sort === 'newest') list.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')) || a.occasion_order - b.occasion_order);
  else list.sort((a, b) => a.occasion_order - b.occasion_order);
  return list;
}

export function OccasionTitleRow({ title, onBack, t }) {
  return (
    <div className="flex items-center gap-1.5 pb-3 pt-2">
      <button type="button" onClick={onBack} aria-label={t('occasions.back', 'Back')} className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="occasion-back">
        <ChevronLeft className="size-6" aria-hidden="true" />
      </button>
      <h1 className="min-w-0 truncate text-[22px] font-extrabold tracking-tight text-navy lg:text-3xl" data-testid="occasion-title">{title}</h1>
    </div>
  );
}

export function OccasionBanner({ occasion, locale, t }) {
  // Theme Calendar V3 (preview flag): the chosen occasion's results banner from the client pack; an occasion without a theme keeps
  // Admin's own banner image (or none).
  const themed = THEME_CALENDAR_V3 ? resultsThemeImage({ pageKey: occasion.key }) : null;
  const img = themed ?? safeImage(occasion.banner_image_url);
  const [broken, setBroken] = useState(false);
  const days = countdownText(occasion.countdown_days, t);
  const title = pick(occasion.banner_title, locale);
  const text = pick(occasion.banner_text, locale);
  const showImage = img && !broken;
  return (
    <section
      className={cn('relative overflow-hidden rounded-2xl', showImage ? 'theme-light min-h-[150px] bg-[#F4EDE4] sm:min-h-[200px] lg:min-h-[240px]' : 'bg-accent/50')}
      data-testid="occasion-banner"
      data-has-image={showImage ? 'true' : 'false'}
    >
      {showImage && (
        <>
          <Image src={img} alt="" fill priority sizes="(min-width: 1024px) 1100px, 100vw" className={cn('object-cover', themed ? THEME_POSITION : 'object-[70%_50%]')} data-theme={themed ? themed.split('/')[2] : undefined} onError={() => setBroken(true)} />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#FBF6EF] via-[#FBF6EF]/85 to-transparent sm:via-[#FBF6EF]/70" />
        </>
      )}
      <div className={cn('relative z-10 flex flex-col justify-center gap-1.5 p-4 sm:p-6 lg:p-8', showImage ? 'max-w-[62%] sm:max-w-[55%] lg:max-w-[45%]' : '')}>
        <p className="text-[22px] font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere] sm:text-[28px] lg:text-[34px]" data-testid="occasion-banner-title">{title}</p>
        {text && <p className="text-[13.5px] leading-snug text-navy/80 sm:text-[15px]" data-testid="occasion-banner-text">{text}</p>}
        {days && (
          <p className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-[12.5px] font-bold text-primary shadow-sm" data-testid="occasion-countdown">
            <CalendarDays className="size-3.5" aria-hidden="true" />{days}
          </p>
        )}
      </div>
    </section>
  );
}

export function OccasionPageScreen({ occasionKey }) {
  const { t, locale } = useLocalization();
  const router = useWorldRouter();
  const { data, isLoading, isError, refetch } = useOccasionPageQuery(occasionKey);
  const { data: categories = [] } = useBrowsableCategories();
  const [category, setCategory] = useState(null);
  const [sort, setSort] = useState('relevant');
  const [sortOpen, setSortOpen] = useState(false);
  const back = () => (typeof window !== 'undefined' && window.history.length > 1 ? router.back() : router.push('/give'));

  const gifts = useMemo(() => data?.gifts ?? [], [data]);
  const presentCats = useMemo(() => new Set(gifts.map((g) => g.category)), [gifts]);
  const chips = categories.filter((c) => presentCats.has(c.giftCategory));
  const visible = useMemo(() => sortGifts(category ? gifts.filter((g) => g.category === category) : gifts, sort), [gifts, category, sort]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 pb-28 pt-3 lg:px-8" data-testid="occasion-loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-[150px] w-full rounded-2xl" />
        <div className={GRID}>{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-2xl" />)}</div>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-3 lg:px-8">
        <OccasionTitleRow title="" onBack={back} t={t} />
        <ErrorState message={t('occasions.error', 'This page could not be loaded.')} onRetry={() => refetch()} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-3 lg:px-8" data-testid="occasion-unavailable">
        <OccasionTitleRow title="" onBack={back} t={t} />
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/50 px-6 py-12 text-center">
          <GiftIcon className="size-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-lg font-extrabold text-navy">{t('occasions.unavailable_title', 'This occasion is not available')}</h2>
          <p className="max-w-sm text-sm text-muted-foreground">{t('occasions.unavailable_text', '')}</p>
          <Link href="/discover" className="mt-2 inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">{t('occasions.empty_cta', 'Discover all gifts')}</Link>
        </div>
      </div>
    );
  }

  const { occasion } = data;
  const countLabel = visible.length === 1 ? t('occasions.count_one', '1 gift') : t('occasions.count', '{count} gifts').replace('{count}', String(visible.length));
  const chipBase = 'inline-flex min-h-9 shrink-0 items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-1 lg:px-8 lg:pb-16" data-testid="occasion-page" data-occasion={occasion.key}>
      <OccasionTitleRow title={pick(occasion.title, locale)} onBack={back} t={t} />
      <OccasionBanner occasion={occasion} locale={locale} t={t} />

      {gifts.length === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-3 rounded-2xl bg-muted/50 px-6 py-12 text-center" data-testid="occasion-empty">
          <GiftIcon className="size-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <p className="max-w-sm text-[15px] font-semibold text-navy">{t('occasions.empty', 'There are no gifts available for this occasion yet.')}</p>
          <Link href="/discover" className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground" data-testid="occasion-empty-cta">{t('occasions.empty_cta', 'Discover all gifts')}</Link>
        </div>
      ) : (
        <>
          {chips.length > 1 && (
            <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label={t('discover.categories', 'Categories')} data-testid="occasion-chips">
              <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={cn(chipBase, category === null ? 'bg-primary text-primary-foreground' : 'bg-muted text-navy hover:bg-muted/70')} data-testid="occasion-chip-all">
                {t('occasions.all_chip', 'All')} ({gifts.length})
              </button>
              {chips.map((c) => (
                <button key={c.id} type="button" aria-pressed={category === c.giftCategory} onClick={() => setCategory(category === c.giftCategory ? null : c.giftCategory)} className={cn(chipBase, category === c.giftCategory ? 'bg-primary text-primary-foreground' : 'bg-muted text-navy hover:bg-muted/70')} data-testid={`occasion-chip-${c.giftCategory}`}>
                  {c.name}
                </button>
              ))}
            </div>
          )}

          <div className="relative mt-3 flex items-center justify-between gap-3">
            <div className="relative">
              <button type="button" onClick={() => setSortOpen((v) => !v)} aria-expanded={sortOpen} aria-haspopup="listbox" className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-[13.5px] font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="occasion-sort">
                <ArrowUpDown className="size-4" aria-hidden="true" />
                {t(`occasions.sort.${sort}`, SORT_FALLBACK[sort])}
              </button>
              {sortOpen && (
                <ul role="listbox" aria-label={t('occasions.sort_label', 'Sort')} className="absolute left-0 z-30 mt-1 w-52 overflow-hidden rounded-2xl bg-background p-1 shadow-xl ring-1 ring-black/5">
                  {SORTS.map((s) => (
                    <li key={s} role="option" aria-selected={sort === s}>
                      <button type="button" onClick={() => { setSort(s); setSortOpen(false); }} className={cn('block min-h-10 w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-muted', sort === s ? 'font-semibold text-primary' : 'text-foreground')} data-testid={`occasion-sort-${s}`}>
                        {t(`occasions.sort.${s}`, SORT_FALLBACK[s])}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="text-[13.5px] text-muted-foreground" data-testid="occasion-count" aria-live="polite">{countLabel}</p>
          </div>

          <div className={cn(GRID, 'mt-2')} data-testid="occasion-grid">
            {visible.map((g) => <GiftCard key={g.id} gift={g} />)}
          </div>
        </>
      )}
    </div>
  );
}
