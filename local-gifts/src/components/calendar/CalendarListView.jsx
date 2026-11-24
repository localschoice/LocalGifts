'use client';

/**
 * Gift Calendar - "List" view (26 Oct review, item 7): the month's occasions as a list grouped by day, instead of the grid.
 * Same data as the grid (`useCalendarMonthQuery`) and the same month navigation, so switching between the two views never
 * shows different things. Occasions are all-day moments (holidays, birthdays, personal dates), shown as "All day".
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search, Cake, PartyPopper, CheckCircle2, CalendarHeart, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { colorForMoment } from '@/lib/calendarColors';
import { giveEntryHref, occasionTitle, CALENDAR_STATUS_META } from '@/lib/calendarGive';
import { Skeleton } from '@/components/ui/skeleton';

function monthKeyOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function CalendarListView({ month, onMonthChange, moments, loading, onEdit }) {
  const { t, locale } = useLocalization();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [year, monthNum] = month.split('-').map(Number);
  const intl = locale === 'nl' ? 'nl-NL' : 'en-US';

  const monthLabel = new Date(Date.UTC(year, monthNum - 1, 1)).toLocaleDateString(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  function shift(delta) {
    const next = new Date(Date.UTC(year, monthNum - 1 + delta, 1));
    onMonthChange(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const byDate = new Map();
    for (const moment of moments ?? []) {
      const title = occasionTitle(moment, locale, t);
      if (needle && !title.toLowerCase().includes(needle)) continue;
      if (!byDate.has(moment.date)) byDate.set(moment.date, []);
      byDate.get(moment.date).push({ moment, title });
    }
    return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [moments, needle, locale, t]);

  return (
    <div className="space-y-3" data-testid="calendar-list-view">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shift(-1)} aria-label={t('calendar.grid.prev_month', 'Previous month')} className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <h2 className="text-[15px] font-bold capitalize text-navy" data-testid="calendar-list-month">{monthLabel}</h2>
          <button type="button" onClick={() => shift(1)} aria-label={t('calendar.grid.next_month', 'Next month')} className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onMonthChange(monthKeyOf(new Date()))}
            className="ml-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted"
          >
            {t('calendar.grid.today', 'Today')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setQuery(''); }}
          aria-label={t('calendar.list.search', 'Search occasions')}
          aria-pressed={searchOpen}
          data-testid="calendar-list-search-toggle"
          className="flex size-9 items-center justify-center rounded-full text-navy transition-colors hover:bg-muted"
        >
          {searchOpen ? <X className="size-4" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
        </button>
      </div>

      {searchOpen && (
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('calendar.list.search_placeholder', 'Search occasions…')}
          data-testid="calendar-list-search"
          className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      )}

      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-muted/30 py-12 text-center" data-testid="calendar-list-empty">
          <CalendarHeart className="size-8 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-foreground">{needle ? t('calendar.list.no_match', 'No occasions match your search.') : t('calendar.list.empty', 'Nothing planned this month.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(([date, items]) => {
            const label = new Date(`${date}T00:00:00.000Z`).toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
            return (
              <section key={date} data-testid="calendar-list-day" className="overflow-hidden rounded-2xl bg-background ring-1 ring-black/5">
                <div className="flex items-center justify-between bg-muted/50 px-4 py-2.5">
                  <h3 className="text-[13px] font-bold capitalize text-navy">{label}</h3>
                  <span className="text-xs text-muted-foreground">
                    {items.length === 1 ? t('calendar.list.one_item', '1 item') : t('calendar.list.n_items', '{count} items').replace('{count}', items.length)}
                  </span>
                </div>
                <ul className="divide-y divide-border">
                  {items.map(({ moment, title }) => {
                    const color = colorForMoment(moment);
                    const Icon = moment.type === 'personal_date' ? Cake : PartyPopper;
                    const status = CALENDAR_STATUS_META[moment.status] ?? CALENDAR_STATUS_META.needed;
                    const editable = onEdit && moment.type === 'personal_date';
                    return (
                      <li key={`${moment.type}:${moment.id}:${moment.date}`} data-testid="calendar-list-item" className="flex items-center gap-2.5 px-3.5 py-3">
                        <span className="w-9 shrink-0 text-[10.5px] font-medium leading-tight text-muted-foreground">{t('calendar.list.all_day', 'All day')}</span>
                        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${color.bg} ${color.text}`}><Icon className="size-[18px]" aria-hidden="true" /></span>
                        <button
                          type="button"
                          onClick={editable ? () => onEdit(moment) : undefined}
                          disabled={!editable}
                          className={`min-w-0 flex-1 text-left ${editable ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <span className="line-clamp-2 break-words text-sm font-bold leading-tight text-navy" data-testid="calendar-list-title">{title}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {moment.type === 'holiday' ? t('calendar.list.holiday', 'Holiday') : t('calendar.list.personal', 'Personal date')}
                          </span>
                        </button>
                        {moment.status === 'needed' ? (
                          <Link href={giveEntryHref(moment)} data-testid="calendar-list-find-gift" className="flex shrink-0 items-center gap-0.5 rounded-full bg-primary px-2.5 py-1.5 text-[11.5px] font-bold text-primary-foreground transition-transform active:scale-95">
                            {moment.has_open_checkout ? t('calendar.continue_gift', 'Continue') : t('calendar.find_a_gift', 'Find a Gift')}
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${status.tone}`}>
                            <CheckCircle2 className="size-3.5" aria-hidden="true" />
                            {t(status.key, status.label)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
