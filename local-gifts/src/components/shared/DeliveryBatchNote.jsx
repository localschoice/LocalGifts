'use client';

/**
 * Shown wherever a customer picks a "send later" time: scheduled Gifts leave in
 * batches (the delivery job runs every few minutes), so a Gift can arrive a
 * little after the chosen time. When the chosen time is known, it says when it
 * will really go out. Times here are Europe/Amsterdam, the same zone the time
 * pickers use.
 */
import { Info } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BATCH_MINUTES, expectedSendTime } from '@/components/given/SendCountdown';

export function DeliveryBatchNote({ scheduledAt, className = '' }) {
  const { t, locale } = useLocalization();
  const loc = locale === 'nl' ? 'nl-NL' : 'en-GB';
  const chosen = scheduledAt ? new Date(scheduledAt).getTime() : null;
  const valid = chosen != null && !Number.isNaN(chosen);
  const actual = valid ? expectedSendTime(chosen) : null;
  const fmt = (ms) => new Date(ms).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });

  return (
    <div role="note" data-testid="delivery-batch-note" className={`flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs leading-relaxed text-orange-900 ring-1 ring-orange-200 ${className}`}>
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>
        {t('checkout.scheduleNote', 'Scheduled Gifts are sent in batches every {minutes} minutes, so yours can arrive up to {minutes} minutes after the time you choose.').replaceAll('{minutes}', String(BATCH_MINUTES))}
        {valid && actual - chosen > 1000 && (
          <> {t('checkout.scheduleNoteActual', 'With your time, it goes out at {actual}.').replace('{actual}', fmt(actual))}</>
        )}
      </p>
    </div>
  );
}
