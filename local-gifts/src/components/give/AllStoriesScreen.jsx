'use client';

/**
 * Give page "Bekijk alles" (brief "Geven | UI & Stories Update V2", Dec 2026): every available Story for the selected region, as the
 * same circles (tap the photo = story viewer, tap the title = its collection page). Same data and viewing status as the row.
 */
import Link from 'next/link';
import { ChevronLeft, Sparkles } from 'lucide-react';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { ThemeCircles, useDiscoverThemes } from '@/components/discover/ThemeCircles';

export function AllStoriesScreen() {
  const { t } = useLocalization();
  const router = useWorldRouter();
  useEnsureDefaultReferenceLocation();
  const { data, isPending, isError } = useDiscoverThemes();
  const empty = !isPending && (isError || !(data?.themes ?? []).length);
  const back = () => (typeof window !== 'undefined' && window.history.length > 1 ? router.back() : router.push('/give'));

  return (
    <div className="mx-auto w-full max-w-3xl pb-28 pt-1 lg:pb-16" data-testid="all-stories">
      <div className="flex items-center gap-1.5 px-4 pb-1 pt-2 lg:px-8">
        <button type="button" onClick={back} aria-label={t('gh.back', 'Back')} className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="all-stories-back">
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
        <h1 className="min-w-0 text-[22px] font-extrabold tracking-tight text-navy [overflow-wrap:anywhere] lg:text-3xl">{t('gh.stories_page_title', 'Make it a moment')}</h1>
      </div>
      <p className="mb-4 px-4 text-sm text-muted-foreground lg:px-8">{t('gh.stories_page_sub', '')}</p>
      {isPending && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-x-2 gap-y-4 px-4 lg:px-8">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="mx-auto size-[70px] rounded-full" />)}
        </div>
      )}
      {empty && (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-2xl bg-muted/50 px-6 py-12 text-center lg:mx-8" data-testid="all-stories-empty">
          <Sparkles className="size-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('gh.stories_empty', 'There is no inspiration available in this region right now.')}</p>
          <Link href="/discover" className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">{t('gh.stories_empty_cta', 'Discover all gifts')}</Link>
        </div>
      )}
      <div className="lg:px-4">
        <ThemeCircles layout="grid" testId="all-stories-list" label={t('gh.stories_page_title', 'Make it a moment')} />
      </div>
    </div>
  );
}
