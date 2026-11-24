'use client';

/**
 * The header of the 46-screen mockup pack (#52): a back arrow on the left, the LocalGifts logo centred, and (when the screen can be
 * dismissed) a close X on the right. The app's NL | EN switch (review #24) is kept, as a small control next to the X.
 * Use it on the Give flow, Personalise, Payment, the recipient screens and My Gifts instead of hand-rolling a header.
 * Not sticky by default (the mock scrolls it away); pass `sticky` for long forms.
 */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, X } from 'lucide-react';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

export function FlowHeader({ onBack, onClose, backLabel = 'Back', closeLabel = 'Close', sticky = false, showLanguage = true, className = '', logoHref = '/home' }) {
  // Client 20 Nov 2026: the header logo always goes Home (customer Home). Pass logoHref={null} only where it must stay inert.
  const logo = <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={151} height={46} priority className={`h-auto w-[112px] mix-blend-multiply ${logoHref ? '' : 'pointer-events-none'}`} />;
  return (
    <header className={`${sticky ? 'sticky top-0 z-20 bg-background' : ''} relative flex h-16 items-center justify-between px-4 ${className}`}>
      <div className="flex min-w-11 items-center">
        {onBack && (
          <button type="button" onClick={onBack} aria-label={backLabel} className="-ml-1 flex size-11 items-center justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ArrowLeft className="size-6" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        {logoHref ? <Link href={logoHref} aria-label="LocalGifts" className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{logo}</Link> : logo}
      </div>
      <div className="flex items-center gap-1">
        {showLanguage && <CustomerLanguageToggle />}
        {onClose && (
          <button type="button" onClick={onClose} aria-label={closeLabel} className="flex size-11 items-center justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-6" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}

/**
 * The page title block of the mock: a big, bold, tight headline with a muted sub line, optionally with a small uppercase eyebrow
 * above it (e.g. "DE AANLEIDING") and a right-aligned counter (e.g. "1 / 4").
 */
export function ScreenTitle({ eyebrow, counter, title, subtitle, className = '' }) {
  return (
    <div className={`px-6 ${className}`}>
      {(eyebrow || counter) && (
        <div className="mb-2 flex items-baseline justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <span>{eyebrow}</span>
          <span>{counter}</span>
        </div>
      )}
      <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy">{title}</h1>
      {subtitle && <p className="mt-3 text-base leading-snug text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

/** Four (or n) thin equal progress segments across the top of a wizard step, as in the mock. */
export function StepBars({ current, total, className = '' }) {
  return (
    <div className={`flex gap-2 px-6 ${className}`} role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={current}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1 flex-1 rounded-full ${i < current ? 'bg-primary' : 'bg-muted-foreground/20'}`} />
      ))}
    </div>
  );
}
