'use client';

/**
 * Give page "Maak er een moment van" (brief "Geven | UI & Stories Update V2", Dec 2026): the existing Ontdek Stories row (ThemeCircles:
 * same stories, viewer, ring colours and 18 / 24 / 36-hour viewing rules) directly under the hero, with a title and "Bekijk alles".
 * Stories come from the shared engine for the selected region (only stories with eligible LIVE Gifts there, Admin order, unseen first);
 * the whole row, title included, is hidden when the region has none.
 */
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { ThemeCircles } from '@/components/discover/ThemeCircles';

export const ALL_STORIES_HREF = '/give/stories';

export function GiveStoriesRow() {
  const { t } = useLocalization();
  useEnsureDefaultReferenceLocation();
  const header = (
    <div className="flex min-h-11 items-center justify-between gap-2 px-4 pb-1">
      <h2 id="give-stories-title" className="min-w-0 text-[17px] font-extrabold min-[360px]:text-[19px] leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">{t('gh.stories_title', 'Make it a moment')}</h2>
      <Link
        href={ALL_STORIES_HREF}
        aria-label={t('gh.stories_all_aria', 'View all moments to give')}
        className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-lg px-2 text-[14px] font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="give-stories-all"
      >
        {t('gh.stories_all', 'View all')}
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
  return (
    <div className="-mx-4 lg:mx-0">
      <ThemeCircles header={header} testId="give-stories" label={t('gh.stories_title', 'Make it a moment')} />
    </div>
  );
}
