'use client';

import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

/** Back link + title, the same visual language as the Profile page (regular red design). */
export function FamilyHeader({ backHref, title, subtitle, actions = null }) {
  const { t } = useLocalization();
  return (
    <header className="mb-4 lg:mb-6">
      <Link href={backHref} className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="family-back">
        <ChevronLeft className="size-4" aria-hidden="true" /> {t('kf.back', 'Back')}
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-[28px] font-extrabold leading-tight text-navy" data-testid="family-title">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {actions}
      </div>
    </header>
  );
}

export const CARD = 'rounded-2xl border border-border/60 bg-background shadow-[0_1px_3px_rgba(0,0,0,0.04)]';
export const PRIMARY_BTN = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
export const GHOST_BTN = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted/50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
