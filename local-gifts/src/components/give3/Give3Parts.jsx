'use client';

/**
 * Give 2.0 (R2) - shared chrome for the new journey: header (back / logo / language), the 3-step stepper
 * (Doel & Wens - Verfijnen - Resultaten), the page title and the primary CTA, plus the pill/tile primitives.
 */
import { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { GiveStepper } from '@/components/give/GiveStepper';
import { useLocalization } from '@/providers/LocalizationProvider';
import { cn } from '@/lib/utils';
import { POP, TAP, useGive3Enter } from '@/lib/give3Motion';

const STEPS = [
  { key: 'wish', path: '/give/wish', labelKey: 'give1.step.moment', fallback: 'Occasion' },
  { key: 'refine', path: '/give/personalise', labelKey: 'give1.step.preferences', fallback: 'Preferences' },
  { key: 'results', path: '/give/review', labelKey: 'give1.step.results', fallback: 'Gifts' },
];

/**
 * Progress for the new 3-step journey. Uses the SAME animated stepper as the earlier Give wizard (the line fills green from step to step
 * and each reached step pops), with the final Results circle turning green too once you are there.
 */
export function Give3Stepper({ current }) {
  const { t } = useLocalization();
  const steps = STEPS.map((s, i) => ({ key: s.key, number: i + 1, label: t(s.labelKey, s.fallback), path: s.path }));
  return (
    <div className="px-6 lg:px-0">
      <GiveStepper current={current} steps={steps} family="give3" completeLast />
    </div>
  );
}

/** Sticky header: phone = FlowHeader (back, logo, NL|EN) ; desktop = slim back row. Stepper below both. */
export function Give3Header({ current, backHref, stepper = true }) {
  const router = useRouter();
  const { t } = useLocalization();
  return (
    <header className="sticky top-0 z-30 bg-background">
      <div className="lg:hidden">
        <FlowHeader onBack={() => router.push(backHref)} backLabel={t('give3.back', 'Back')} />
      </div>
      <div className="hidden border-b border-border/60 px-4 py-2 lg:block">
        <div className="mx-auto flex w-full max-w-[1100px] items-center lg:px-6">
          <button type="button" onClick={() => router.push(backHref)} className="flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('give3.back', 'Back')}
          </button>
        </div>
      </div>
      {stepper && (
        <div className="pt-1 lg:pt-3">
          <Give3Stepper current={current} />
        </div>
      )}
    </header>
  );
}

export function Give3Title({ title, subtitle, center = false, compact = false }) {
  const enter = useGive3Enter();
  return (
    <motion.div {...enter(0)} className={cn('space-y-1', !compact && 'space-y-1.5', center && 'text-center')}>
      <h1 className={cn('font-extrabold leading-[1.1] tracking-tight text-navy', compact ? 'text-[24px] lg:text-4xl' : 'text-[28px] lg:text-4xl', center && 'text-balance lg:text-[30px]')}>{title}</h1>
      {subtitle && <p className={cn('leading-snug text-muted-foreground', compact ? 'text-sm' : 'text-base', center && 'mx-auto max-w-2xl lg:text-base')}>{subtitle}</p>}
    </motion.div>
  );
}

/** Wide page container for the restyled Step 1/2 (desktop uses a big, wide view; phone stays one column). */
export function Give3Wide({ children, className }) {
  return <div className={cn('mx-auto w-full max-w-[1100px] px-4 pb-40 pt-4 sm:px-6 lg:px-10 lg:pb-28 lg:pt-4', className)}>{children}</div>;
}

/**
 * Primary CTA. Phone: fixed to the bottom like the other Give steps; desktop: inline at the end of the content.
 * `hint` (optional) is a short line above the button (e.g. why it is disabled). `secondary` = optional { label, onClick }.
 */
export function Give3Cta({ label, onClick, disabled = false, hint, testId, secondary, inline = false }) {
  const button = (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : TAP}
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      data-testid={testId}
      className="relative flex h-14 w-full items-center justify-center rounded-2xl bg-primary px-5 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 lg:w-auto lg:min-w-64 lg:rounded-xl"
    >
      <span>{label}</span>
      <ArrowRight className="absolute right-5 size-5" aria-hidden="true" />
    </motion.button>
  );
  return (
    <div className={cn(inline ? 'shrink-0 pt-1' : 'fixed inset-x-0 bottom-0 z-40 bg-background px-6 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 lg:static lg:z-auto lg:bg-transparent lg:px-0 lg:pb-0')}>
      <div className="mx-auto flex max-w-2xl flex-col lg:max-w-none lg:items-end lg:gap-2">
        {hint && (
          <p className="pb-1.5 text-center text-sm text-muted-foreground lg:pb-0" data-testid={testId ? `${testId}-hint` : undefined}>
            {hint}
          </p>
        )}
        {secondary}
        {button}
      </div>
    </div>
  );
}

/** Pill toggle (single or multi select): aria-pressed, check mark + border + fill (never colour only), 44px target. Press feedback + the check pops in. */
export function Give3Pill({ selected, onClick, children, testId, className, variants }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      whileTap={TAP}
      variants={variants}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-center text-[15px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted/50',
        className
      )}
    >
      <AnimatePresence initial={false}>
        {selected && (
          <motion.span key="check" {...POP} className="inline-flex shrink-0">
            <Check className="size-4" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
      {children}
    </motion.button>
  );
}

/**
 * Photo tile for Step 1 (occasions) and Step 2 (preferences) - 26 Oct review: a photo with the round icon top-left and the label
 * over a dark fade at the bottom, a red ring + check when chosen. Fills the grid cell it is put in, so a grid of them can be sized
 * to fit one phone screen.
 */
export function Give3PhotoTile({ src, icon, label, selected, onClick, testId, compact = false, children }) {
  // An option Admin adds later has no photo yet: the tile falls back to a soft tint instead of a broken image.
  const [photoMissing, setPhotoMissing] = useState(false);
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      whileTap={TAP}
      className={cn(
        'relative h-full min-h-0 w-full overflow-hidden rounded-2xl lg:h-auto lg:aspect-[16/10] bg-muted text-left shadow-sm ring-1 ring-black/5 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected && 'ring-2 ring-primary'
      )}
    >
      {src && !photoMissing && <Image src={src} alt="" aria-hidden="true" fill sizes="(min-width: 1024px) 300px, 34vw" className="object-cover" onError={() => setPhotoMissing(true)} />}
      {(!src || photoMissing) && <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-accent to-muted" />}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
      <span className={cn('absolute left-[6%] top-[8%] flex aspect-square items-center justify-center rounded-full bg-white/95 shadow-sm', compact ? 'w-[27%] max-w-10' : 'w-[31%] max-w-12')}>{icon}</span>
      <AnimatePresence initial={false}>
        {selected && (
          <motion.span key="badge" {...POP} className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3 stroke-3" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
      <span className={cn('absolute inset-x-1.5 bottom-1.5 font-bold leading-tight text-white', compact ? 'text-[11.5px]' : 'text-[12.5px]')}><span className="hyphens-auto [overflow-wrap:break-word] [text-shadow:0_1px_3px_rgba(0,0,0,.5)] sm:text-sm">{label}</span></span>
      {children}
    </motion.button>
  );
}
