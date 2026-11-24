'use client';

/**
 * Gift Calendar - annual progress (LocalGifts 1.0 section 9): of the occasions you track for the year, how many have a gift arranged. Only the
 * customer's own occasions count (holidays are shown on the calendar but are not "yours to remember").
 */
import { motion, useReducedMotion } from 'motion/react';
import { Gift } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export function CalendarProgress({ progress }) {
  const { t } = useLocalization();
  const reduce = useReducedMotion();
  if (!progress || progress.total === 0) return null;
  const pct = Math.round((progress.arranged / progress.total) * 100);
  return (
    <section aria-label={t('calendar.progress.title', 'Your year in gifts')} className="rounded-3xl bg-background p-4 shadow-sm ring-1 ring-black/5" data-testid="calendar-progress">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-primary"><Gift className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-navy" data-testid="calendar-progress-text">
            {t('calendar.progress.text', '{arranged} of {total} gifts arranged in {year}').replace('{arranged}', progress.arranged).replace('{total}', progress.total).replace('{year}', progress.year)}
          </p>
          <p className="text-xs text-muted-foreground">
            {progress.arranged === progress.total
              ? t('calendar.progress.done', 'Every occasion is taken care of.')
              : t('calendar.progress.sent', '{sent} already sent').replace('{sent}', progress.sent)}
          </p>
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.arranged}>
        <motion.div className="h-full rounded-full bg-primary" initial={reduce ? false : { width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} />
      </div>
    </section>
  );
}
