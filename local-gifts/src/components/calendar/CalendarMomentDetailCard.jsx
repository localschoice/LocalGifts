'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — the featured "what's selected"
 * card. Direct user request: take the dribbble appointment-app reference's
 * DESIGN approach (bold icon+title header, clock/relationship info rows,
 * a clear action row) — not its dark olive-green skin or its literal
 * "Cancel/Reschedule" appointment actions, which don't apply here. Built
 * with this app's own red/white/black tokens and this feature's own real
 * actions (Edit/Delete a personal date, Find/Continue a Gift).
 */
import Link from 'next/link';
import { motion } from 'motion/react';
import { Cake, PartyPopper, Clock3, Users, Trash2, Pencil, CheckCircle2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { colorForMoment } from '@/lib/calendarColors';
import { giveEntryHref, occasionTitle, CALENDAR_STATUS_META } from '@/lib/calendarGive';

export function CalendarMomentDetailCard({ moment, onDelete, onEdit }) {
  const { t, locale } = useLocalization();
  const name = occasionTitle(moment, locale, t);
  const subtitle = moment.recurrence === 'once' ? t('calendar.add.repeat_once', 'One time') : moment.type === 'personal_date' ? t('calendar.add.repeat_yearly', 'Every year') : null;
  const status = CALENDAR_STATUS_META[moment.status] ?? CALENDAR_STATUS_META.needed;
  const Icon = moment.type === 'personal_date' ? Cake : PartyPopper;
  const color = colorForMoment(moment);

  const dayLabel = moment.days_remaining === 0
    ? t('calendar.today', 'Today')
    : moment.days_remaining === 1
      ? t('calendar.tomorrow', 'Tomorrow')
      : t('calendar.days_remaining', 'In {count} days').replace('{count}', moment.days_remaining);

  const fullDateLabel = new Date(`${moment.date}T00:00:00.000Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });

  const canEdit = moment.type === 'personal_date' && !!onEdit;
  const canDelete = moment.type === 'personal_date' && !!onDelete;

  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } } }}
      className="space-y-4 rounded-3xl bg-background p-5 shadow-sm ring-1 ring-black/5"
    >
      <div className="flex items-center gap-3">
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-full ${color.bg} ${color.text}`}>
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-navy">{name}</p>
          {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center gap-2.5 text-sm text-navy">
          <Clock3 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="capitalize">{fullDateLabel}</span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">{dayLabel}</span>
        </div>
        {moment.relationship && (
          <div className="flex items-center gap-2.5 text-sm text-navy">
            <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{t(`calendar.rel.${moment.relationship}`, moment.relationship)}</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-border pt-4">
        {canEdit && (
          <button
            type="button"
            onClick={() => onEdit(moment)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-sm font-bold text-navy transition-colors hover:bg-muted"
          >
            <Pencil className="size-3.5" aria-hidden="true" /> {t('calendar.edit_date', 'Edit')}
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(moment)}
            aria-label={t('calendar.delete_date', 'Delete date')}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        )}

        {moment.status === 'needed' ? (
          <Link
            href={giveEntryHref(moment)}
            data-testid="detail-find-gift"
            className="flex flex-1 items-center justify-center rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.02] active:scale-95"
          >
            {moment.has_open_checkout ? t('calendar.continue_gift', 'Continue') : t('calendar.find_a_gift', 'Find a Gift')}
          </Link>
        ) : (
          <span data-testid="detail-status" className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold ${status.tone}`}>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {t(status.key, status.label)}
          </span>
        )}
      </div>
    </motion.div>
  );
}
