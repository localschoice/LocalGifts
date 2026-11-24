'use client';

/**
 * When a scheduled Gift goes out. The live "Sends in 00:06:41" clock only
 * appears (and only ticks) in the last 24 hours; further away it just says
 * "Tomorrow, 14:30" or the date and time. When it reaches zero it shows
 * "Sending..." and re-checks the list every few seconds so the card moves on
 * as soon as the delivery job has sent it.
 */
import { useEffect, useState } from 'react';
import { Clock, Info } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalization } from '@/providers/LocalizationProvider';

const pad = (n) => String(n).padStart(2, '0');
const DAY_MS = 24 * 3600 * 1000;
// The backend delivery job runs every 5 minutes, so a Gift goes out at the first run at or after
// the chosen time. The clock counts down to that real moment, and says why it can be a bit later.
// Set NEXT_PUBLIC_DELIVERY_BATCH_MINUTES to match however often the delivery job really runs in production.
export const BATCH_MINUTES = Number(process.env.NEXT_PUBLIC_DELIVERY_BATCH_MINUTES) || 5;
export const DELIVERY_BATCH_MS = BATCH_MINUTES * 60 * 1000;
export const expectedSendTime = (scheduledAtMs) => Math.ceil(scheduledAtMs / DELIVERY_BATCH_MS) * DELIVERY_BATCH_MS;

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${days > 0 ? `${days}d ` : ''}${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function SendCountdown({ scheduledAt, className = '' }) {
  const { t, locale } = useLocalization();
  const queryClient = useQueryClient();
  const chosen = new Date(scheduledAt).getTime();
  const target = expectedSendTime(chosen);
  const delayed = target - chosen > 1000;
  const [infoOpen, setInfoOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const remaining = target - now;
  const due = remaining <= 0;
  const ticking = remaining <= DAY_MS;

  // Tick every second only in the last 24 hours; before that a slow check is enough to notice when it starts.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ticking ? 1000 : 30000);
    return () => clearInterval(id);
  }, [ticking]);

  // Once due, poll for the delivery job having sent it.
  useEffect(() => {
    if (!due) return undefined;
    const id = setInterval(() => queryClient.invalidateQueries({ queryKey: ['given'] }), 8000);
    return () => clearInterval(id);
  }, [due, queryClient]);

  let label;
  if (due) {
    label = t('given.sending', 'Sending…');
  } else if (ticking) {
    label = `${t('given.sendsIn', 'Sends in')} ${formatCountdown(remaining)}`;
  } else {
    const locNow = locale === 'nl' ? 'nl-NL' : 'en-GB';
    const when = new Date(target);
    const time = when.toLocaleTimeString(locNow, { hour: '2-digit', minute: '2-digit' });
    const tomorrow = new Date(now + DAY_MS);
    const isTomorrow = when.toDateString() === tomorrow.toDateString();
    label = isTomorrow
      ? `${t('given.tomorrow', 'Tomorrow')}, ${time}`
      : `${when.toLocaleDateString(locNow, { day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`;
  }

  const loc = locale === 'nl' ? 'nl-NL' : 'en-GB';
  const fmtTime = (ms) => new Date(ms).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });

  return (
    <div className={`${className}`}>
      <p className="flex items-center gap-1 text-xs font-semibold text-orange-700" data-testid="send-countdown" data-ticking={ticking && !due ? 'true' : 'false'} aria-live="off">
        <Clock className="size-3" aria-hidden="true" />
        {label}
        {delayed && !due && (
          <button
            type="button"
            data-testid="send-countdown-info"
            aria-label={t('given.sendInfoLabel', 'Why is this later than I chose?')}
            aria-expanded={infoOpen}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setInfoOpen((v) => !v); }}
            className="ml-0.5 rounded-full text-orange-700/80 hover:text-orange-800"
          >
            <Info className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </p>
      {infoOpen && delayed && !due && (
        <div role="note" data-testid="send-countdown-note" className="absolute right-0 top-full z-20 mt-1 w-60 rounded-xl bg-background p-3 text-xs font-normal leading-relaxed text-foreground shadow-lg ring-1 ring-black/10">
          {t('given.sendInfo', 'You chose {chosen}. Scheduled Gifts are sent in batches every {minutes} minutes, so this one goes out at {actual}.')
            .replace('{chosen}', fmtTime(chosen))
            .replace('{actual}', fmtTime(target))
            .replace('{minutes}', String(BATCH_MINUTES))}
        </div>
      )}
    </div>
  );
}
