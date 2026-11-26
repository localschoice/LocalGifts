'use client';

/**
 * Gift Calendar "Herinner mij / Remind me" (client brief 26 Nov 2026, page 9): one compact field. Collapsed it shows the chosen values
 * ("7 dagen, 1 dag"); tapping it opens an inline checkbox list (no extra pop-up, no separate save: it is saved with the occasion).
 * "Geen herinnering" is exclusive: picking it clears the others, picking another clears it. `value` = days before, [] = no reminder.
 */
import { useId, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { REMINDER_OFFSET_OPTIONS } from '@/hooks/useGiftCalendarAdd';

function Row({ checked, onClick, label, testId }) {
  return (
    <li>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={checked}
        onClick={onClick}
        data-testid={testId}
        className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm text-navy transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-md border', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background')} aria-hidden="true">
          {checked && <Check className="size-3.5" />}
        </span>
        {label}
      </button>
    </li>
  );
}

export function ReminderOffsetsField({ value, onChange }) {
  const { t } = useLocalization();
  const [open, setOpen] = useState(false);
  const listId = useId();
  // An old "3 dagen" choice is shown (and kept) while it is selected; it is not offered otherwise.
  const options = [...new Set([...REMINDER_OFFSET_OPTIONS, ...value])].sort((a, b) => b - a);
  const none = value.length === 0;

  const short = (d) => (d === 0 ? t('calendar.remind.short_d0', 'On the day') : d === 1 ? t('calendar.remind.short_day', '1 day') : t('calendar.remind.short_days', '{n} days').replace('{n}', d));
  const summary = none ? t('calendar.remind.none', 'No reminder') : [...value].sort((a, b) => b - a).map(short).join(', ');

  const toggle = (d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => b - a));

  return (
    <div className="rounded-xl border border-border bg-background" data-testid="occ-reminders">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        data-testid="occ-reminders-toggle"
        className="flex min-h-11 w-full items-center gap-3 px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
      >
        <span className="text-sm font-semibold text-navy">{t('calendar.remind.label', 'Remind me')}</span>
        <span className="ml-auto truncate text-sm text-muted-foreground" data-testid="occ-reminders-summary">{summary}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} role="menu" aria-label={t('calendar.remind.label', 'Remind me')} className="space-y-0.5 border-t border-border p-1.5">
          {options.map((d) => (
            <Row key={d} checked={value.includes(d)} onClick={() => toggle(d)} label={t(`calendar.remind.d${d}`, `${d} days before`)} testId={`occ-remind-${d}`} />
          ))}
          <Row checked={none} onClick={() => onChange([])} label={t('calendar.remind.none', 'No reminder')} testId="occ-remind-none" />
        </ul>
      )}
    </div>
  );
}
