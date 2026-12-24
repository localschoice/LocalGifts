'use client';

/**
 * LocalGifts for Kids phase 2: small building blocks shared by the child-mode screens (page title with a way back, empty state,
 * child-only route wrapper).
 */
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { cn } from '@/lib/utils';
import { ChildModeSwap } from './ChildModeSwap';

export function ChildPageTitle({ backHref = '/kids/voor-jou', eyebrow, title, subtitle, right = null, testId }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <Link href={backHref} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-[var(--primary-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-child-back">
          <ChevronLeft className="size-5" aria-hidden="true" /> {eyebrow ?? t('kids.common.back', 'Back')}
        </Link>
        {right}
      </div>
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-foreground lg:text-4xl">{title}</h1>
      {subtitle && <p className="text-[15px] text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

export function ChildEmpty({ icon: Icon, title, body, ctaHref, ctaLabel, onCta, testId }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 rounded-3xl bg-accent/60 px-6 py-10 text-center" data-testid={testId}>
      {Icon && <span className="flex size-16 items-center justify-center rounded-full bg-background"><Icon className="size-8 text-primary" aria-hidden="true" /></span>}
      <p className="max-w-xs text-lg font-extrabold text-foreground">{title}</p>
      {body && <p className="max-w-xs text-sm text-muted-foreground">{body}</p>}
      {ctaHref && <Link href={ctaHref} className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full px-6 font-bold')} data-testid={testId ? `${testId}-cta` : undefined}>{ctaLabel}</Link>}
      {!ctaHref && onCta && <button type="button" onClick={onCta} className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full px-6 font-bold')} data-testid={testId ? `${testId}-cta` : undefined}>{ctaLabel}</button>}
    </div>
  );
}

export function ChildGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="kids-child-loading">
      {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="aspect-[4/5] w-full rounded-2xl" />)}
    </div>
  );
}

function Redirect({ to }) {
  const router = useRouter();
  useEffect(() => { router.replace(to); }, [router, to]);
  return null;
}

/** A child-mode-only page: outside child mode the visitor goes to `fallbackHref` (the phase-1 screen). */
export function ChildOnly({ children, fallbackHref = '/kids/voor-jou' }) {
  return <ChildModeSwap child={children}><Redirect to={fallbackHref} /></ChildModeSwap>;
}

export const childScreen = 'mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-24 pt-4 lg:max-w-5xl lg:gap-7 lg:px-8 lg:pt-8';

/** A reused regular screen that must never mount in child mode (it would call adult endpoints): child mode goes to `childHref`. */
export function NotInChildMode({ childHref = '/kids/my-gifts', children }) {
  return <ChildModeSwap child={<Redirect to={childHref} />}>{children}</ChildModeSwap>;
}
