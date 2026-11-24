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
import { colorForMoment } from '@/lib/calendarColors';

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAY_LABELS = {
  en: { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' },
  nl: { mon: 'M', tue: 'D', wed: 'W', thu: 'D', fri: 'V', sat: 'Z', sun: 'Z' },
};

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
export function CalendarGrid({ month, onMonthChange, moments, selectedDate, onSelectDate, canCreate, onCreateEvent }) {
  const { t, locale } = useLocalization();
  const [year, monthNum] = month.split('-').map(Number);
  const todayKey = toDateKey(new Date());
  const [popoverDate, setPopoverDate] = useState(null);
  const containerRef = useRef(null);

  const cells = useMemo(() => buildMonthCells(year, monthNum), [year, monthNum]);

  const momentsByDate = useMemo(() => {
    const map = new Map();
    for (const moment of moments ?? []) {
      if (!map.has(moment.date)) map.set(moment.date, []);
      map.get(moment.date).push(moment);
    }
    return map;
  }, [moments]);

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
              const dayMoments = momentsByDate.get(dateKey) ?? [];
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
                    className="relative flex flex-col items-center gap-0.5 py-1.5"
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
                    {dayMoments.length > 0 && (
                      <span className="flex items-center gap-0.5" aria-hidden="true">
                        {dayMoments.slice(0, 4).map((moment) => (
                          <span
                            key={`${moment.type}:${moment.id}`}
                            className={`size-1.5 rounded-full ${colorForMoment(moment).dot}`}
                          />
                        ))}
                      </span>
                    )}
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
    </div>
  );
}
