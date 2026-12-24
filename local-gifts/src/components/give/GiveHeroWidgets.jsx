'use client';

/**
 * Give Home (client final visual handoff, 20 Nov 2026): the two rows under the hero.
 *   "Binnenkort iets te vieren?"  a white card with the Admin-managed occasion cards in ONE horizontally scrollable row (Admin order,
 *                                  Christmas shows its countdown). Tapping a card opens Give Step 2 with that occasion already selected
 *                                  (`giveOccasionHref`); the title + arrow still open "Alle momenten".
 *   "Jouw cadeaukalender"          a white card that opens the existing Gift Calendar.
 *   "Uitnodiging maken"            3 Dec 2026 (brief "Navigation & profile": Create invitation under Give): the same white card, opening the
 *                                  existing invitation flow (/invites/new; guests get that flow's own sign-in prompt).
 * Dec 2026 (brief "Geven | UI & Stories Update V2"): renamed "Iets te vieren?" with exactly three cards (pickCelebrateOccasions:
 *   upcoming celebrations first, then personal occasions such as Verjaardag / Jubileum; Bedankje only fills a missing slot). A countdown
 *   only when the occasion has an actual date (Admin's fixed-date rule, or Easter / Mother's / Father's Day by the calendar rules).
 *   Calendar and invitation cards unchanged.
 * Renders the calendar + invitation cards alone when no occasion is active / the occasion API is not available yet. On desktop the two
 * cards stack in the right-hand column.
 */
import Link from 'next/link';
import Image from 'next/image';
import { CalendarHeart, ChevronRight, MailPlus } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useSyncExternalStore } from 'react';
import { useOccasionPagesQuery } from '@/hooks/useOccasionPages';
import { ALL_MOMENTS_HREF, countdownText, giveOccasionHref, pick, pickCelebrateOccasions, safeImage } from '@/lib/occasionPages';
import { cn } from '@/lib/utils';

const noopSubscribe = () => () => {};
const card = 'rounded-2xl bg-white shadow-[0_6px_24px_-12px_rgba(80,50,20,0.35)] ring-1 ring-black/5';

export function GiveHeroWidgets({ className }) {
  const { t, locale } = useLocalization();
  const { data: all = [], isLoading } = useOccasionPagesQuery();
  // the selection depends on today's date: chosen in the browser only (the page may be prerendered on another day)
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const occasions = mounted ? pickCelebrateOccasions(all) : [];
  const loading = isLoading || (!mounted && all.length > 0);

  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="give-hero-widgets">
      {(loading || occasions.length > 0) && (
        <section className={cn(card, 'min-w-0 py-3')} aria-labelledby="give-occasions-title" data-testid="give-occasions-widget">
          <Link href={ALL_MOMENTS_HREF} className="mx-2 flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give-occasions-all">
            <h2 id="give-occasions-title" className="text-[19px] font-extrabold leading-tight tracking-tight text-navy">{t('gh.celebrate', 'Something to celebrate?')}</h2>
            <ChevronRight className="size-5 shrink-0 text-navy" aria-hidden="true" />
          </Link>
          <ul
            className="mt-1.5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label={t('occasions.widget_label', 'Upcoming occasions')}
            data-testid="give-occasions-row"
          >
            {loading && occasions.length === 0
              ? Array.from({ length: 3 }).map((_, i) => <li key={i} className="h-[132px] min-w-0 flex-1 basis-0 animate-pulse rounded-xl bg-muted" />)
              : occasions.map((o) => {
                const img = safeImage(o.tile_image_url);
                const days = countdownText(o.days, t);
                return (
                  <li key={o.key} className="min-w-0 flex-1 basis-0 snap-start">
                    <Link
                      href={giveOccasionHref(o.key)}
                      className="group flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/10 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      data-testid={`give-occasion-tile-${o.key}`}
                    >
                      <span className="relative block aspect-[1.25/1] bg-red-50">
                        {img && <Image src={img} alt="" fill sizes="(min-width: 1024px) 220px, 33vw" className="object-cover transition-transform duration-300 group-hover:scale-105" />}
                      </span>
                      <span className="flex flex-1 flex-col px-2 pb-2 pt-1.5">
                        <span className="line-clamp-2 text-[13px] font-bold leading-tight text-navy [overflow-wrap:anywhere] hyphens-auto">{pick(o.tile_label, locale)}</span>
                        {days && <span className="whitespace-nowrap text-[12px] font-bold leading-tight text-primary" data-testid="give-occasion-countdown">{days}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3">
        <Link
          href="/calendar"
          className={cn(card, 'group flex min-h-16 items-center gap-3 px-4 py-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary')}
          data-testid="give-calendar-widget"
        >
          <CalendarHeart className="size-7 shrink-0 text-primary" strokeWidth={1.7} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">{t('give.home.cal_title', 'Your gift calendar')}</span>
            <span className="block text-[13px] leading-snug text-neutral-600">{t('occasions.calendar_sub', 'Save your special moments.')}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <Link
          href="/invites/new"
          className={cn(card, 'group flex min-h-16 items-center gap-3 px-4 py-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary')}
          data-testid="give-invite-widget"
        >
          <MailPlus className="size-7 shrink-0 text-primary" strokeWidth={1.7} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-extrabold leading-tight tracking-tight text-navy [overflow-wrap:anywhere]">{t('np.give.invite_title', 'Create invitation')}</span>
            <span className="block text-[13px] leading-snug text-neutral-600">{t('np.give.invite_sub', 'Invite others to celebrate a moment together.')}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
