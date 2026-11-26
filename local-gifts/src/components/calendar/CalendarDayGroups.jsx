'use client';

/**
 * Gift Calendar v1 (client brief 26 Nov 2026) - what is on one date, used by the date details (Calendar view) and by each day of the List view:
 * "Persoonlijke gelegenheden" first, then each annual occasion with its Gifts nested under it, then standalone Gifts. Every Gift opens on its own;
 * an occasion without a Gift offers "Vind een Gift", or "Doorgaan" when a checkout for it was already started.
 */
import Link from 'next/link';
import { ChevronRight, Trash2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { colorForMoment, colorForGift } from '@/lib/calendarColors';
import { giveEntryHref, occasionTitle, giftHref, GIFT_STATUS_META, resumeCheckoutHref, rememberCheckoutToResume } from '@/lib/calendarGive';

// Wraps on narrow phones: the status / action moves under the title instead of squeezing it.
const ROW = 'flex min-h-12 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl bg-muted/40 px-3 py-1.5';

function GiftStatusLink({ gift, testid = 'cal-gift-link' }) {
  const { t } = useLocalization();
  const meta = GIFT_STATUS_META[gift.status] ?? GIFT_STATUS_META.arranged;
  const color = colorForGift(gift);
  return (
    <Link href={giftHref(gift)} data-testid={testid} data-gift-id={gift.id} className={`flex shrink-0 items-center gap-0.5 rounded-full py-1 pl-1 text-xs font-semibold ${color.text} hover:underline`}>
      {t('calendar.v1.gift.count_one', '1 Gift')} · {t(meta.key, meta.label)}
      <ChevronRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

/** "Nog te regelen · Vind een Gift" (or "Doorgaan" for a checkout already started for this moment). */
function ToArrange({ moment }) {
  const { t } = useLocalization();
  const resume = resumeCheckoutHref(moment);
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs">
      <span className="text-muted-foreground">{t('calendar.v1.to_arrange', 'To arrange')} ·</span>
      {resume ? (
        <Link href={resume} onClick={() => rememberCheckoutToResume(moment)} data-testid="cal-continue" className="flex items-center gap-0.5 rounded-full py-1 font-bold text-primary hover:underline">
          {t('calendar.continue_gift', 'Continue')}<ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      ) : (
        <Link href={giveEntryHref(moment)} data-testid="cal-find-gift" className="flex items-center gap-0.5 rounded-full py-1 font-bold text-primary hover:underline">
          {t('calendar.find_a_gift', 'Find a Gift')}<ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    </span>
  );
}

function DeleteButton({ moment, onDelete }) {
  const { t } = useLocalization();
  if (!onDelete || moment.type !== 'personal_date') return null;
  return (
    <button type="button" onClick={() => onDelete(moment)} aria-label={t('calendar.delete_date', 'Delete date')} data-testid="cal-delete" className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
      <Trash2 className="size-3.5" aria-hidden="true" />
    </button>
  );
}

function Title({ moment, onEdit, className = '' }) {
  const { t, locale } = useLocalization();
  const title = occasionTitle(moment, locale, t);
  const editable = onEdit && moment.type === 'personal_date';
  return editable ? (
    <button type="button" onClick={() => onEdit(moment)} className={`min-w-0 flex-1 text-left ${className}`} data-testid="cal-occasion-title">
      <span className="line-clamp-2 break-words">{title}</span>
    </button>
  ) : (
    <span className={`min-w-0 flex-1 ${className}`} data-testid="cal-occasion-title"><span className="line-clamp-2 break-words">{title}</span></span>
  );
}

/** One personal occasion: its Gift(s) nested under it, or what is still to arrange. */
function PersonalRow({ moment, onEdit, onDelete }) {
  const { t } = useLocalization();
  const gifts = moment.gifts ?? [];
  return (
    <li data-testid="cal-occasion" data-kind="personal" className="space-y-1">
      <div className={ROW}>
        <span className={`size-2 shrink-0 rounded-full ${colorForMoment(moment).dot}`} aria-hidden="true" />
        <Title moment={moment} onEdit={onEdit} className="min-w-[7.5rem] text-[13px] font-bold leading-tight text-navy" />
        <span className="ml-auto flex items-center">
          {gifts.length === 1 ? <GiftStatusLink gift={gifts[0]} />
            : gifts.length > 1 ? <span className="shrink-0 text-xs font-semibold text-muted-foreground">{t('calendar.v1.gift.count', '{count} Gifts').replace('{count}', gifts.length)}</span>
              : <ToArrange moment={moment} />}
          <DeleteButton moment={moment} onDelete={onDelete} />
        </span>
      </div>
      {gifts.length > 1 && (
        <ul className="ml-5 divide-y divide-border">
          {gifts.map((g) => <GiftRow key={g.id} gift={g} />)}
        </ul>
      )}
    </li>
  );
}

/** A Gift nested under an occasion (or standalone): who it is for + its own status. */
function GiftRow({ gift, standalone = false }) {
  const { t, locale } = useLocalization();
  const who = gift.recipient_name || (locale === 'nl' ? gift.title_nl : gift.title_en) || 'Gift';
  return (
    <li data-testid={standalone ? 'cal-standalone' : 'cal-nested-gift'} className="flex min-h-10 items-center gap-2 py-1">
      {standalone && <span className={`size-2 shrink-0 rounded-full ${colorForGift(gift).dot}`} aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-navy">{standalone ? t('calendar.v1.gift.for', 'For {name}').replace('{name}', who) : who}</span>
      <GiftStatusLink gift={gift} />
    </li>
  );
}

/** A multi-day occurrence (one occurrence over several local days): "t/m 12 december". */
function UntilLabel({ endDate }) {
  const { t, locale } = useLocalization();
  const end = new Date(`${endDate}T00:00:00Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return <span className="shrink-0 text-[11px] text-muted-foreground" data-testid="cal-until">{t('calendar.v1.until', 'until {date}').replace('{date}', end)}</span>;
}

/** One annual occasion as its own heading, its Gifts nested under it. */
function AnnualGroup({ moment, onEdit, onDelete }) {
  const gifts = moment.gifts ?? [];
  return (
    <section data-testid="cal-group-annual" data-kind="annual" className="space-y-1">
      <div className="flex min-h-9 items-center gap-2" data-testid="cal-occasion" data-kind="annual">
        <span className={`size-2 shrink-0 rounded-full ${colorForMoment(moment).dot}`} aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <Title moment={moment} onEdit={onEdit} className="text-sm font-bold text-navy" />
          {moment.end_date && moment.end_date !== moment.date && <UntilLabel endDate={moment.end_date} />}
        </span>
        <DeleteButton moment={moment} onDelete={onDelete} />
      </div>
      {gifts.length === 0 && <div className="ml-4 flex justify-end"><ToArrange moment={moment} /></div>}
      {gifts.length > 0 && (
        <ul className="ml-4 divide-y divide-border">
          {gifts.map((g) => <GiftRow key={g.id} gift={g} />)}
        </ul>
      )}
    </section>
  );
}

/**
 * @param {{personal: object[], annual: object[], standalone: object[]}} day - one entry of buildDayIndex()
 * @param {(moment) => void} [onEdit] / [onDelete] - the existing edit / delete actions (personal dates, signed in)
 */
export function CalendarDayGroups({ day, onEdit, onDelete }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-3" data-testid="cal-day-groups">
      {day.personal.length > 0 && (
        <section data-testid="cal-group-personal" className="space-y-1.5">
          <h4 className="text-[13px] font-bold text-navy">{t('calendar.v1.group.personal', 'Personal occasions')}</h4>
          <ul className="space-y-1.5">
            {day.personal.map((m) => <PersonalRow key={`${m.type}:${m.id}`} moment={m} onEdit={onEdit} onDelete={onDelete} />)}
          </ul>
        </section>
      )}
      {day.annual.map((m) => <AnnualGroup key={`${m.type}:${m.id}`} moment={m} onEdit={onEdit} onDelete={onDelete} />)}
      {day.standalone.length > 0 && (
        <section data-testid="cal-group-standalone" className="space-y-1">
          <h4 className="text-[13px] font-bold text-navy">{t('calendar.v1.group.standalone', 'Gifts')}</h4>
          <ul className="divide-y divide-border">
            {day.standalone.map((g) => <GiftRow key={g.id} gift={g} standalone />)}
          </ul>
        </section>
      )}
    </div>
  );
}
