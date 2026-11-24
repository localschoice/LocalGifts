'use client';

import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { BusinessLanguageToggle } from './BusinessLanguageToggle';

/**
 * The per-screen header pattern used throughout the mockup: a bold navy
 * title, top-left, optionally with a back chevron (detail/sub-screens —
 * "Gift detail", "Sale detail", "Redeem — verified", etc.) and optional
 * right-side actions (the "..." menu on Gift detail, the EN locale toggle
 * on the shared-states screens). Every real page should use this instead
 * of hand-rolling its own header markup, so the header stays visually
 * identical app-wide.
 */
export function PageHeader({ title, backHref, actions }) {
  return (
    <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-1">
        {backHref && (
          <Link
            href={backHref}
            aria-label="Back"
            className="-ml-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-navy hover:bg-muted"
          >
            <ChevronLeft className="size-5" />
          </Link>
        )}
        <h1 className="min-w-0 break-words text-lg font-bold text-navy">{title}</h1>
      </div>
      {/* Review #24 - NL | EN switch on every business screen */}
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <BusinessLanguageToggle />
      </div>
    </header>
  );
}
