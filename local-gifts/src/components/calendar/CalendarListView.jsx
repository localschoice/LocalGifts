'use client';

/**
 * Gift Calendar - "List" view (26 Oct review, item 7): the month's occasions as a list grouped by day, instead of the grid.
 * Same data as the grid (`useCalendarMonthQuery`) and the same month navigation, so switching between the two views never
 * shows different things.
 * Gift Calendar v1 (brief 26 Nov 2026): each day uses the same groups as the date details (personal occasions, each annual occasion with its
 * Gifts nested, standalone Gifts), compact rows, a relative date per day; a multi-day occurrence is listed once, on its first day in the month.
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, CalendarHeart, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { occasionTitle, buildDayIndex } from '@/lib/calendarGive';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarDayGroups } from './CalendarDayGroups';

function monthKeyOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function CalendarListView({ month, onMonthChange, moments, standaloneGifts, loading, onEdit, onDelete }) {
  const { t, locale } = useLocalization();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [year, monthNum] = month.split('-').map(Number);
  const intl = locale === 'nl' ? 'nl-NL' : 'en-GB';

  const monthLabel = new Date(Date.UTC(year, monthNum - 1, 1)).toLocaleDateString(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  function shift(delta) {
    const next = new Date(Date.UTC(year, monthNum - 1 + delta, 1));
    onMonthChange(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const matching = (moments ?? []).filter((m) => !needle || occasionTitle(m, locale, t).toLowerCase().includes(needle));
    const gifts = (standaloneGifts ?? []).filter((g) => !needle || [g.recipient_name, g.title_nl, g.title_en].some((x) => x?.toLowerCase().includes(needle)));
    const monthStart = `${month}-01`;
    const index = buildDayIndex(matching, gifts);
    return [...index.entries()]
      .filter(([date]) => date.startsWith(month))
      .map(([date, day]) => [date, { ...day, annual: day.annual.filter((m) => (m.date < monthStart ? monthStart : m.date) === date) }])
      .filter(([, day]) => day.personal.length || day.annual.length || day.standalone.length)
      .sort(([a], [b]) => a.localeCompare(b));
  }, [moments, standaloneGifts, needle, locale, t, month]);

  const todayKey = localTodayKey();
  function relative(date) {
    const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86400000);
    if (days === 0) return t('calendar.today', 'Today');
    if (days === 1) return t('calendar.tomorrow', 'Tomorrow');
    if (days === -1) return t('calendar.v1.yesterday', 'Yesterday');
    return days > 0 ? t('calendar.days_remaining', 'In {count} days').replace('{count}', days) : t('calendar.v1.days_ago', '{count} days ago').replace('{count}', -days);
  }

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
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}</div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-muted/30 py-12 text-center" data-testid="calendar-list-empty">
          <CalendarHeart className="size-8 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-foreground">{needle ? t('calendar.list.no_match', 'No occasions match your search.') : t('calendar.list.empty', 'Nothing planned this month.')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {groups.map(([date, day]) => {
            const label = new Date(`${date}T00:00:00.000Z`).toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
            return (
              <section key={date} data-testid="calendar-list-day" data-date={date} className="overflow-hidden rounded-2xl bg-background ring-1 ring-black/5">
                <div className="flex items-center justify-between gap-2 bg-muted/50 px-3 py-2">
                  <h3 className="text-[13px] font-bold text-navy first-letter:uppercase">{label}</h3>
                  <span className="shrink-0 text-xs text-muted-foreground" data-testid="calendar-list-relative">{relative(date)}</span>
                </div>
                <div className="p-2.5">
                  <CalendarDayGroups day={day} onEdit={onEdit} onDelete={onDelete} />
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
