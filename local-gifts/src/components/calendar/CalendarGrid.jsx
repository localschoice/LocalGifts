'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — direct user request: "I want an
 * actual calendar like a Google Calendar" (the original build was just a
 * flat upcoming-list, no real month grid). A real month view: 7 columns,
 * weeks of rows, every day in the month real and tappable, days with a
 * moment marked with a dot, prev/next/Today navigation.
 *
 * Monday-first week (not Sunday-first) — matches this app's own established
 * NL-first convention (e.g. lib/holidayRules.js's own Dutch public-holiday
 * seed, business opening-hours day order elsewhere in this app).
 *
 * Direct follow-up request: clicking a date should offer a tooltip-style
 * "create event" button right there (pre-filling that date), and a date
 * with multiple events should show each in a different color. The brief's
 * own §2 "Personal dates" already specifies "User can add" a date — this
 * is a faster entry point into that same, already-built flow, not a new
 * concept.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { CAL_HEX } from '@/lib/calendarColors';
import { buildDayIndex, indicatorText, standaloneState } from '@/lib/calendarGive';

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAY_LABELS = {
  en: { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' },
  nl: { mon: 'M', tue: 'D', wed: 'W', thu: 'D', fri: 'V', sat: 'Z', sun: 'Z' },
};

/**
 * Gift Calendar v1 (brief 26 Nov 2026): at most three centred indicators under a date, in this order - Personal (red), Annual (gold),
 * standalone Gift (blue unopened / green all opened / half-half mixed). One record = a plain core, 2-9 the number, 10+ "9+". Below 360 px the
 * numbers do not fit three-across, so the cores become dots; the day's accessible label always carries the exact counts.
 */
function Core({ kind, count, background }) {
  const text = indicatorText(count);
  return (
    <span
      data-testid={`cal-ind-${kind}`}
      data-count={count}
      style={{ background }}
      className="flex size-1.5 items-center justify-center rounded-full font-bold leading-none text-white min-[360px]:size-[13px] min-[360px]:text-[8px]"
    >
      <span className="max-[359px]:hidden">{text}</span>
    </span>
  );
}

const STANDALONE_BG = {
  unopened: CAL_HEX.unopened,
  opened: CAL_HEX.opened,
  mixed: `linear-gradient(90deg, ${CAL_HEX.unopened} 50%, ${CAL_HEX.opened} 50%)`,
};

function DayIndicators({ day }) {
  if (!day) return null;
  const gifts = day.standalone;
  if (!day.personal.length && !day.annual.length && !gifts.length) return null;
  const state = gifts.length ? standaloneState(gifts) : null;
  return (
    <span className="flex h-1.5 items-center justify-center gap-px min-[360px]:h-[13px]" aria-hidden="true" data-testid="cal-indicators">
      {day.personal.length > 0 && <Core kind="personal" count={day.personal.length} background={CAL_HEX.personal} />}
      {day.annual.length > 0 && <Core kind="annual" count={day.annual.length} background={CAL_HEX.annual} />}
      {gifts.length > 0 && <span className="contents" data-state={state}><Core kind={`gift-${state}`} count={gifts.length} background={STANDALONE_BG[state]} /></span>}
    </span>
  );
}

function toDateKey(date) {
  return date.toISOString().slice(0, 10);
}

/** Builds a full 6-row (42-cell) month grid including leading/trailing days from adjacent months — the standard calendar-grid shape. */
function buildMonthCells(year, month) {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  // getUTCDay(): 0=Sunday..6=Saturday — convert to Monday-first (0=Monday..6=Sunday).
  const leadingDays = (firstOfMonth.getUTCDay() + 6) % 7;
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(gridStart.getUTCDate() - leadingDays);

  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(gridStart);
    date.setUTCDate(date.getUTCDate() + i);
    return { date, inMonth: date.getUTCMonth() === month - 1 };
  });
}

/**
 * @param {string} month - "YYYY-MM"
 * @param {(month: string) => void} onMonthChange
 * @param {Array<object>} moments - this month's moments (from useCalendarMonthQuery)
 * @param {string|null} selectedDate - "YYYY-MM-DD"
 * @param {(date: string) => void} onSelectDate
 * @param {boolean} [canCreate] - whether the click popover's "create event" button should show (signed-in only)
 * @param {(date: string) => void} [onCreateEvent] - called with the clicked date when "create event" is pressed
 */
export function CalendarGrid({ month, onMonthChange, moments, standaloneGifts, selectedDate, onSelectDate, canCreate, onCreateEvent }) {
  const { t, locale } = useLocalization();
  const [year, monthNum] = month.split('-').map(Number);
  const todayKey = toDateKey(new Date());
  const [popoverDate, setPopoverDate] = useState(null);
  const containerRef = useRef(null);

  const cells = useMemo(() => buildMonthCells(year, monthNum), [year, monthNum]);

  const dayIndex = useMemo(() => buildDayIndex(moments, standaloneGifts), [moments, standaloneGifts]);
  const intl = locale === 'nl' ? 'nl-NL' : 'en-GB';

  /** "5 december: 2 persoonlijk, 1 jaarlijks, 3 Gifts, waarvan 1 geopend" - exact counts, whatever the indicators can show. */
  function dayLabel(date, day) {
    const parts = [date.toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })];
    if (day?.personal.length) parts.push(t('calendar.v1.aria.personal', '{count} personal').replace('{count}', day.personal.length));
    if (day?.annual.length) parts.push(t('calendar.v1.aria.annual', '{count} annual').replace('{count}', day.annual.length));
    if (day?.standalone.length) parts.push(t('calendar.v1.aria.gifts', '{count} Gifts, {opened} opened').replace('{count}', day.standalone.length).replace('{opened}', day.standalone.filter((g) => g.opened).length));
    return parts.join(', ');
  }

  const monthLabel = new Date(Date.UTC(year, monthNum - 1, 1)).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  useEffect(() => {
    if (!popoverDate) return;
    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setPopoverDate(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [popoverDate]);

  function shiftMonth(delta) {
    const next = new Date(Date.UTC(year, monthNum - 1 + delta, 1));
    onMonthChange(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
    setPopoverDate(null);
  }

  function goToToday() {
    const now = new Date();
    onMonthChange(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    onSelectDate(toDateKey(now));
    setPopoverDate(null);
  }

  function handleDayClick(dateKey) {
    onSelectDate(dateKey);
    if (!canCreate) return;
    setPopoverDate((current) => (current === dateKey ? null : dateKey));
  }

  function handleCreateClick(dateKey) {
    setPopoverDate(null);
    onCreateEvent?.(dateKey);
  }

  return (
    <div ref={containerRef} className="rounded-2xl bg-background p-3 shadow-sm ring-1 ring-black/5 sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label={t('calendar.grid.prev_month', 'Previous month')}
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold capitalize text-navy">{monthLabel}</h2>
          <button
            type="button"
            onClick={goToToday}
            className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted"
          >
            {t('calendar.grid.today', 'Today')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label={t('calendar.grid.next_month', 'Next month')}
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAY_KEYS.map((key) => (
          <span key={key} className="text-[11px] font-bold uppercase text-muted-foreground">
            {WEEKDAY_LABELS[locale === 'nl' ? 'nl' : 'en'][key]}
          </span>
        ))}

        <AnimatePresence mode="wait">
          <motion.div
            key={month}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="col-span-7 grid grid-cols-7 gap-y-1"
          >
            {cells.map(({ date, inMonth }, index) => {
              const dateKey = toDateKey(date);
              const day = dayIndex.get(dateKey);
              const isToday = dateKey === todayKey;
              const isSelected = dateKey === selectedDate;
              const isPopoverOpen = popoverDate === dateKey;
              // Last two rows (of 6): open the popover above the cell so it
              // isn't clipped against the bottom of the grid/viewport.
              const openAbove = Math.floor(index / 7) >= 4;
              return (
                <div key={dateKey} className="relative flex justify-center">
                  <button
                    type="button"
                    onClick={() => handleDayClick(dateKey)}
                    aria-label={dayLabel(date, day)}
                    aria-pressed={isSelected}
                    data-date={dateKey}
                    className="relative flex min-h-[3.25rem] w-full flex-col items-center justify-start gap-0.5 rounded-xl py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <span
                      className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                        isSelected
                          ? 'bg-primary text-primary-foreground'
                          : isToday
                            ? 'bg-primary/10 text-primary'
                            : inMonth
                              ? 'text-navy hover:bg-muted'
                              : 'text-muted-foreground/40'
                      }`}
                    >
                      {date.getUTCDate()}
                    </span>
                    <DayIndicators day={day} />
                  </button>

                  <AnimatePresence>
                    {isPopoverOpen && canCreate && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: openAbove ? 4 : -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        transition={{ duration: 0.12 }}
                        className={`absolute left-1/2 z-30 -translate-x-1/2 ${openAbove ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                      >
                        <button
                          type="button"
                          onClick={() => handleCreateClick(dateKey)}
                          className="flex items-center gap-1 whitespace-nowrap rounded-full bg-navy px-3 py-1.5 text-xs font-bold text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          {t('calendar.grid.create_event', 'Create event')}
                        </button>
                        <span
                          className={`absolute left-1/2 -translate-x-1/2 border-4 border-transparent ${
                            openAbove ? 'top-full border-t-navy' : 'bottom-full border-b-navy'
                          }`}
                          aria-hidden="true"
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Compact legend (brief 26 Nov): Persoonlijk / Jaarlijks / Gift */}
      <ul className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-border pt-2 text-[11px] font-medium text-muted-foreground" data-testid="calendar-legend">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: CAL_HEX.personal }} aria-hidden="true" />{t('calendar.v1.legend.personal', 'Personal')}</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: CAL_HEX.annual }} aria-hidden="true" />{t('calendar.v1.legend.annual', 'Annual')}</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: STANDALONE_BG.mixed }} aria-hidden="true" />{t('calendar.v1.legend.gift', 'Gift')}</li>
      </ul>
    </div>
  );
}
