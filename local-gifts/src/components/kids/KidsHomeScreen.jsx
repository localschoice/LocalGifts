'use client';

/**
 * LocalGifts for Kids, Phase 0: Kids Home. Same full-width hero layout as the regular Home (orange via `theme-kids` on the shell),
 * then the Admin-approved Kids Gifts for the selected region. Everything shown comes from the server (`world=kids`): the server
 * returns nothing while Kids is off or the region is not live, and this screen then shows the "not available" state with a way back.
 * Until parental controls exist (Phase 2) the catalogue is for use with an adult (client decision, 10 Dec), stated on the hero.
 * The hero photo is a placeholder until the client supplies the Kids visuals (lib/kids/world.js KIDS_HERO_IMAGE).
 */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Users } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { GiftCard } from '@/components/discover/GiftCard';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { useKidsGifts, useKidsStatus } from '@/hooks/useKids';
import { useLocalization } from '@/providers/LocalizationProvider';
import { KIDS_HERO_IMAGE } from '@/lib/kids/world';
import { cn } from '@/lib/utils';

function ExitLink({ className = '' }) {
  const { t } = useLocalization();
  return (
    <Link href="/home" data-testid="kids-exit" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--primary-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}>
      <ArrowLeft className="size-4" aria-hidden="true" /> {t('kids.header.exit', 'Back to LocalGifts')}
    </Link>
  );
}

export function KidsHomeScreen() {
  const { t } = useLocalization();
  useEnsureDefaultReferenceLocation();
  const status = useKidsStatus();
  const live = status.data?.region_live === true;
  const gifts = useKidsGifts({ enabled: live });
  const items = gifts.data?.gifts ?? [];

  if (status.isLoading) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4" data-testid="kids-loading">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }

  if (!live) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-6 py-16 text-center" data-testid="kids-unavailable">
        <p className="text-lg font-bold text-foreground">
          {status.data?.enabled ? t('kids.common.region_empty', "There's not much to discover here yet.") : t('kids.state.disabled', "This world isn't available right now.")}
        </p>
        {status.isError && (
          <Button variant="outline" className="rounded-full" onClick={() => status.refetch()} data-testid="kids-retry">{t('kids.common.retry', 'Try again')}</Button>
        )}
        <ExitLink />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-7 px-4 pb-24 pt-1 lg:max-w-5xl lg:gap-10 lg:px-8 lg:pt-0" data-testid="kids-home">
      <section data-testid="kids-hero" className="relative -mx-4 flex min-h-[calc(100svh-12rem)] flex-col justify-end overflow-hidden bg-[#2b1a0a] px-5 pb-7 pt-24 lg:mx-[calc(50%_-_50vw)] lg:min-h-[calc(100svh-6rem)] lg:px-0 lg:pb-20">
        <Image src={KIDS_HERO_IMAGE} alt="" fill priority sizes="100vw" className="object-cover object-[70%_center]" unoptimized data-testid="kids-hero-image" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent lg:bg-gradient-to-r lg:from-black/80 lg:via-black/45 lg:to-transparent" />
        <div className="relative z-10 max-w-xl lg:mx-auto lg:w-full lg:max-w-5xl lg:px-8">
          <div className="lg:max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/90">{t('kids.home.eyebrow', 'LITTLE PEOPLE. BIG MOMENTS.')}</p>
            <h1 className="mt-3 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white lg:text-6xl">{t('kids.home.title', "There's so much fun to discover.")}</h1>
            <p className="mt-4 text-[15px] leading-snug text-white/90 lg:text-lg">{t('kids.home.body', 'Discover gifts, fun places and adventures. For you, to share, or for someone you love.')}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white" data-testid="kids-supervised">
              <Users className="size-3.5" aria-hidden="true" /> {t('kids.gift.supervised', 'With an adult')}
            </p>
            <div className="mt-6">
              <a href="#kids-gifts" data-testid="kids-discover" className={cn(buttonVariants({ size: 'lg' }), 'h-14 gap-2 rounded-full px-6 font-bold')}>
                {t('kids.home.discover', 'Start exploring')} <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <section id="kids-gifts" className="scroll-mt-4 space-y-3" data-testid="kids-gifts" aria-labelledby="kids-gifts-title">
        <h2 id="kids-gifts-title" className="text-xl font-extrabold text-foreground lg:text-2xl">{t('kids.home.evergreen', 'Fun things nearby')}</h2>
        {gifts.isLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-56 rounded-2xl" /></div>
        ) : gifts.isError ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">{t('kids.discover.empty', "We haven't found any matching ideas yet.")}</p>
            <Button variant="outline" className="rounded-full" onClick={() => gifts.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
          </div>
        ) : items.length ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="kids-gift-grid">
            {items.map((gift) => <GiftCard key={gift.id} gift={gift} />)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="kids-gifts-empty">{t('kids.discover.empty', "We haven't found any matching ideas yet.")}</p>
        )}
      </section>

      <ExitLink className="self-center" />
    </div>
  );
}
