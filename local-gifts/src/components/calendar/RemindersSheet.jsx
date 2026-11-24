'use client';

/**
 * Gift Calendar - the customer's in-app reminders (LocalGifts 1.0 section 9: reminders go out by in-app notification and email). Each one is
 * "Emma's birthday is in 7 days" and opens Give with the occasion and the person already filled in.
 */
import { useRouter } from 'next/navigation';
import { Bell, CalendarClock } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCalendarRemindersQuery, useMarkReminderRead } from '@/hooks/useGiftCalendar';

/** The bell with an unread dot, for the calendar header. */
export function RemindersBell({ onClick }) {
  const { t } = useLocalization();
  const { data } = useCalendarRemindersQuery();
  const unread = (data?.data ?? []).filter((r) => !r.is_read).length;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={unread > 0 ? t('calendar.reminders.bell_unread', 'Reminders, {n} unread').replace('{n}', unread) : t('calendar.reminders.title', 'Reminders')}
      data-testid="reminders-bell"
      className="relative flex size-9 items-center justify-center rounded-full bg-muted/50 text-navy transition-colors hover:bg-muted"
    >
      <Bell className="size-4" aria-hidden="true" />
      {unread > 0 && (
        <span data-testid="reminders-unread" className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">{unread}</span>
      )}
    </button>
  );
}

export function RemindersSheet({ open, onOpenChange }) {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const { data, isLoading } = useCalendarRemindersQuery();
  const markRead = useMarkReminderRead();
  const reminders = data?.data ?? [];

  function openReminder(r) {
    if (!r.is_read) markRead.mutate(r.id);
    onOpenChange(false);
    const path = r.metadata?.give_path;
    if (path && path.startsWith('/give/')) router.push(path);
  }

  const when = (iso) => new Date(iso).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', { day: 'numeric', month: 'short' });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{t('calendar.reminders.title', 'Reminders')}</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-2.5 p-5">
          {isLoading ? null : reminders.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center" data-testid="reminders-empty">
              <span className="flex size-14 items-center justify-center rounded-full bg-accent"><CalendarClock className="size-7 text-primary" aria-hidden="true" /></span>
              <p className="text-sm font-semibold text-navy">{t('calendar.reminders.empty', 'No reminders yet')}</p>
              <p className="max-w-xs text-xs text-muted-foreground">{t('calendar.reminders.empty_sub', 'We remind you before a birthday or occasion so you have time to find a gift.')}</p>
            </div>
          ) : (
            <ul className="space-y-2.5" data-testid="reminders-list">
              {reminders.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => openReminder(r)}
                    data-testid="reminder-item"
                    className={cn('flex w-full items-start gap-3 rounded-2xl p-3.5 text-left shadow-sm ring-1 ring-black/5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', r.is_read ? 'bg-background' : 'bg-accent/60')}
                  >
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-600"><CalendarClock className="size-4" aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm text-navy', r.is_read ? 'font-medium' : 'font-bold')}>{r.title}</span>
                      {r.description && <span className="block text-xs text-muted-foreground">{r.description}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{when(r.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
