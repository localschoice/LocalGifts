'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — one upcoming moment row. The
 * primary action switches with the real, derived status (brief §6 "Smart
 * updates"): needed → "Find a Gift", started → "Continue your Gift",
 * purchased/sent → a plain "Gift ready ✓" / "Gift sent" badge, no CTA (no
 * more buy nudging once it's handled — same brief line).
 */
import Link from 'next/link';
import { motion } from 'motion/react';
import { Cake, PartyPopper, Trash2, CheckCircle2, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { colorForMoment } from '@/lib/calendarColors';
import { giveEntryHref, occasionTitle, CALENDAR_STATUS_META, giftHref, resumeCheckoutHref, rememberCheckoutToResume } from '@/lib/calendarGive';

export function CalendarMomentCard({ moment, onDelete, onEdit }) {
  const { t, locale } = useLocalization();
  const title = occasionTitle(moment, locale, t);
  const status = CALENDAR_STATUS_META[moment.status] ?? CALENDAR_STATUS_META.needed;
  const Icon = moment.type === 'personal_date' ? Cake : PartyPopper;
  // Gift Calendar v1 (brief 26 Nov): red for a personal occasion, gold for an annual one - the same colours as the month view.
  const color = colorForMoment(moment);
  const firstGift = moment.gifts?.[0] ?? null;
  const resume = resumeCheckoutHref(moment);

  const dayLabel = moment.days_remaining === 0
    ? t('calendar.today', 'Today')
    : moment.days_remaining === 1
      ? t('calendar.tomorrow', 'Tomorrow')
      : t('calendar.days_remaining', 'In {count} days').replace('{count}', moment.days_remaining);

  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } } }}
      className="flex items-center gap-2.5 rounded-2xl bg-background px-3 py-2.5 shadow-sm ring-1 ring-black/5"
      data-testid="moment-card"
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${color.bg} ${color.text}`}>
        <Icon className="size-4" aria-hidden="true" />
      </span>

      <button
        type="button"
        onClick={onEdit ? () => onEdit(moment) : undefined}
        disabled={!onEdit}
        className={`min-w-0 flex-1 text-left ${onEdit ? 'cursor-pointer' : 'cursor-default'}`}
      >
        <p className="truncate text-sm font-bold text-navy" data-testid="moment-title">{title}</p>
        <p className="text-xs text-muted-foreground">
          {dayLabel}{moment.recurrence === 'once' ? ` · ${t('calendar.add.repeat_once', 'One time')}` : ''}
        </p>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        {moment.status === 'needed' ? (
          <Link
            href={resume ?? giveEntryHref(moment)}
            onClick={resume ? () => rememberCheckoutToResume(moment) : undefined}
            data-testid="moment-find-gift"
            className="rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition-transform hover:scale-105 active:scale-95"
          >
            {resume ? t('calendar.continue_gift', 'Continue') : t('calendar.find_a_gift', 'Find a Gift')}
          </Link>
        ) : firstGift ? (
          // "Gift geregeld" opens the linked Gift (brief 26 Nov)
          <Link href={giftHref(firstGift)} data-testid="moment-gift-arranged" className="flex items-center gap-0.5 rounded-full bg-[#3985C6]/10 py-1.5 pl-2.5 pr-1.5 text-xs font-bold text-[#2F6FA6] dark:text-[#8EC1EE] transition-transform active:scale-95">
            {t('calendar.v1.gift_arranged', 'Gift arranged')}
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <span data-testid="moment-status" className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${status.tone}`}>
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            {t(status.key, status.label)}
          </span>
        )}
        {moment.type === 'personal_date' && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(moment)}
            aria-label={t('calendar.delete_date', 'Delete date')}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
