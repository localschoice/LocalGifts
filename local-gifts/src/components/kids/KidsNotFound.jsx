'use client';

/**
 * LocalGifts for Kids: the friendly "not here" state of a Kids Gift or Store page. The server answers 404 for anything outside the
 * approved Kids catalogue (deep links included), so this is also what an unapproved or removed Gift / place looks like in Kids.
 * Offers safe alternatives (Kids Discover) instead of the regular error.
 */
import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWorld } from '@/hooks/useWorld';
import { cn } from '@/lib/utils';

export function KidsNotFound({ discoverPath = '/discover', testId = 'kids-not-found' }) {
  const { t } = useLocalization();
  const { href } = useWorld();
  return (
    <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center" data-testid={testId}>
      <span className="flex size-20 items-center justify-center rounded-full bg-accent">
        <SearchX className="size-9 text-primary" aria-hidden="true" />
      </span>
      <p className="max-w-xs text-lg font-bold text-foreground">{t('kids.state.not_found', "We can't find this anymore.")}</p>
      <Link href={href(discoverPath)} className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full px-6 font-bold')} data-testid={`${testId}-alternatives`}>
        {t('kids.gift.alternatives', 'See other ideas')}
      </Link>
      <Link href={href('/home')} className="text-sm font-semibold text-[var(--primary-text)] underline underline-offset-2">{t('kids.nav.home', 'Home')}</Link>
    </div>
  );
}
