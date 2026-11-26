'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — the main customer-facing screen.
 * Guest-viewable (holidays only, per the real `GET /api/lg/calendar`
 * endpoint's own optionalCustomerAuth posture) — only the "+ Add date"
 * action requires a real account, per direct user instruction: "if a user
 * want to create a date they must be prompt to login if they are not."
 *
 * Direct user follow-up ("I want an actual calendar like a Google
 * Calendar") — the original build was just a flat upcoming-list; this now
 * leads with a real month grid (CalendarGrid.jsx), a selected-day detail
 * panel, and keeps the original "what's coming up" agenda list below it
 * (still real, still useful — Google Calendar itself pairs a month grid
 * with an Agenda view, not one or the other).
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Plus, CalendarHeart, CalendarDays, List, Settings2, Users } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { PageHeader } from '@/components/customer/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { useCalendarQuery, useCalendarMonthQuery, usePersonalDatesQuery, useDeletePersonalDate } from '@/hooks/useGiftCalendar';
import { CalendarGrid } from './CalendarGrid';
import { CalendarMomentCard } from './CalendarMomentCard';
import { CalendarDayGroups } from './CalendarDayGroups';
import { buildDayIndex, dayGiftCount } from '@/lib/calendarGive';
import { AddPersonalDateSheet } from './AddPersonalDateSheet';
import { HolidayPreferencesSheet } from './HolidayPreferencesSheet';
import { PeopleSheet } from './PeopleSheet';
import { RemindersBell, RemindersSheet } from './RemindersSheet';
import { CalendarProgress } from './CalendarProgress';
import { CalendarListView } from './CalendarListView';

const staggerContainer = { hidden: {}, visible: { transition: { staggerChildren: 0.05 } } };

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function CalendarScreen() {
  const router = useRouter();
  const { t, locale } = useLocalization();
  const { session, loading: authLoading } = useCustomerAuth();

  const [month, setMonth] = useState(currentMonthKey);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  // 26 Oct review (item 7): Calendar (month grid) or List (occasions grouped by day). `?view=list` opens the list straight away.
  const [view, setView] = useState(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'list' ? 'list' : 'calendar'));

  const { data: monthData, isLoading: monthLoading, isError: monthError } = useCalendarMonthQuery(month);
  const { data, isLoading, isError } = useCalendarQuery();
  const { data: personalDates } = usePersonalDatesQuery();
  const deleteDate = useDeletePersonalDate();

  const [addOpen, setAddOpen] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  // Direct user instruction: personal dates "can be saved in their profile
  // they can update or delete it" — null = adding new, a row = editing it
  // (AddPersonalDateSheet reads/writes both through the same form).
  const [editingDate, setEditingDate] = useState(null);
  // Direct user request: clicking a date in the grid should offer a
  // "create event" button that pre-fills that date.
  const [newDateDefault, setNewDateDefault] = useState(null);

  function handleAddDate() {
    if (!session) {
      // Direct user instruction: "if a user want to create a date they
      // must be prompt to login if they are not" — the real, existing
      // sign-in flow (with `next` so they land right back here) IS the
      // prompt; no second, separately-invented modal needed.
      router.push('/sign-in?next=/calendar');
      return;
    }
    setEditingDate(null);
    setNewDateDefault(null);
    setAddOpen(true);
  }

  // Review #50 - "Add an occasion" on the Give home links here with ?add=1: open the existing add sheet straight away (a guest
  // is sent to sign in and lands back with the sheet opening). Read from the address once, then tidy the URL.
  useEffect(() => {
    if (authLoading) return; // wait for the session check - a signed-in user must not be sent to sign in
    if (new URLSearchParams(window.location.search).get('add') !== '1') return;
    window.history.replaceState(null, '', '/calendar');
    queueMicrotask(() => {
      if (!session) { router.push('/sign-in?next=%2Fcalendar%3Fadd%3D1'); return; }
      setEditingDate(null);
      setNewDateDefault(null);
      setAddOpen(true);
    });
  }, [session, authLoading, router]);

  function handleCreateEventForDate(dateKey) {
    if (!session) {
      router.push('/sign-in?next=/calendar');
      return;
    }
    setEditingDate(null);
    setNewDateDefault(dateKey);
    setAddOpen(true);
  }

  function handleEdit(moment) {
    const fullDate = personalDates?.find((d) => d.id === moment.id);
    if (!fullDate) return;
    setEditingDate(fullDate);
    setAddOpen(true);
  }

  function handleDelete(moment) {
    deleteDate.mutate(moment.id);
  }

  const moments = data?.moments ?? [];
  const monthMoments = monthData?.moments ?? [];
  const standaloneGifts = monthData?.standalone_gifts ?? [];
  // Gift Calendar v1: the selected date's occasions (multi-day annual occurrences included on every day) and standalone Gifts
  const selectedDay = buildDayIndex(monthMoments, standaloneGifts).get(selectedDate) ?? { personal: [], annual: [], standalone: [] };
  const selectedOccasions = selectedDay.personal.length + selectedDay.annual.length;
  const selectedGifts = dayGiftCount(selectedDay);
  // "Zaterdag 5 december 2026" / "Saturday 5 December 2026" (no comma after the weekday, as in the brief)
  const selectedDateObj = new Date(`${selectedDate}T00:00:00.000Z`);
  const dateIntl = locale === 'nl' ? 'nl-NL' : 'en-GB';
  const selectedDateLabel = `${selectedDateObj.toLocaleDateString(dateIntl, { weekday: 'long', timeZone: 'UTC' })} ${selectedDateObj.toLocaleDateString(dateIntl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
  const countText = (n, one, many, oneFallback, manyFallback) => (n === 1 ? t(one, oneFallback) : t(many, manyFallback).replace('{count}', n));

  return (
    <div className="mx-auto w-full max-w-lg pb-40 lg:pb-24">
      <PageHeader
        onBack={() => router.back()}
        right={
          session && (
            <div className="flex items-center gap-1.5">
              <RemindersBell onClick={() => setRemindersOpen(true)} />
              <button
                type="button"
                onClick={() => setPeopleOpen(true)}
                aria-label={t('calendar.people.title', 'People')}
                data-testid="people-button"
                className="flex size-9 items-center justify-center rounded-full bg-muted/50 text-navy transition-colors hover:bg-muted"
              >
                <Users className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setHolidaysOpen(true)}
                aria-label={t('calendar.holidays.title', 'Holidays')}
                className="flex size-9 items-center justify-center rounded-full bg-muted/50 text-navy transition-colors hover:bg-muted"
              >
                <Settings2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          )
        }
      >
        <h1 className="text-center text-sm font-medium">{t('calendar.title', 'Gift Calendar')}</h1>
      </PageHeader>

      <div className="space-y-5 p-4">
        <div role="tablist" aria-label={t('calendar.title', 'Gift Calendar')} className="grid grid-cols-2 gap-1 rounded-2xl bg-muted/60 p-1" data-testid="calendar-view-toggle">
          {[['calendar', CalendarDays, t('calendar.view.calendar', 'Calendar')], ['list', List, t('calendar.view.list', 'List')]].map(([key, Icon, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={view === key}
              data-testid={`calendar-view-${key}`}
              onClick={() => setView(key)}
              className={`flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${view === key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-navy'}`}
            >
              <Icon className="size-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {view === 'list' ? (
          <CalendarListView
            month={month}
            onMonthChange={setMonth}
            moments={monthMoments}
            standaloneGifts={standaloneGifts}
            loading={monthLoading}
            onEdit={session ? handleEdit : undefined}
            onDelete={session ? handleDelete : undefined}
          />
        ) : (
        <>
        <CalendarProgress progress={monthData?.progress ?? data?.progress} />
        {/* Real month grid — direct user request. */}
        <CalendarGrid
          month={month}
          onMonthChange={setMonth}
          moments={monthLoading ? [] : monthMoments}
          standaloneGifts={monthLoading ? [] : standaloneGifts}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          canCreate={!!session}
          onCreateEvent={handleCreateEventForDate}
        />
        {monthError && <p className="text-center text-sm text-destructive">{t('calendar.error', 'Could not load your calendar')}</p>}

        {/* Selected day detail panel — direct user request to adopt the
            dribbble reference's card DESIGN (bold icon+title, clock/
            relationship rows, a clear action row), rebuilt with this app's
            own brand tokens and real actions, not its color scheme. */}
        <section className="space-y-3" data-testid="calendar-date-details" aria-live="polite">
          <div>
            <h2 className="text-base font-bold text-navy first-letter:uppercase" data-testid="calendar-date-heading">{selectedDateLabel}</h2>
            {(selectedOccasions > 0 || selectedGifts > 0) && (
              <p className="text-xs text-muted-foreground" data-testid="calendar-date-summary">
                {[
                  selectedOccasions > 0 && countText(selectedOccasions, 'calendar.v1.day.occasions_one', 'calendar.v1.day.occasions', '1 occasion', '{count} occasions'),
                  selectedGifts > 0 && countText(selectedGifts, 'calendar.v1.day.gifts_one', 'calendar.v1.day.gifts', '1 Gift arranged', '{count} Gifts arranged'),
                ].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {selectedOccasions === 0 && selectedDay.standalone.length === 0 ? (
            <p className="rounded-2xl bg-muted/20 p-4 text-center text-sm text-muted-foreground">
              {t('calendar.grid.nothing_today', 'Nothing on this day.')}
            </p>
          ) : (
            <CalendarDayGroups day={selectedDay} onEdit={session ? handleEdit : undefined} onDelete={session ? handleDelete : undefined} />
          )}
        </section>

        {/* Agenda — the original "what's coming up" list, still real and
            useful alongside the grid above (same pairing Google Calendar's
            own Month + Agenda views make). Count badge next to the heading
            mirrors the reference's "Upcoming ①" treatment. */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-navy">{t('calendar.upcoming', 'Upcoming')}</h2>
            {moments.length > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                {moments.length}
              </span>
            )}
          </div>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px] w-full rounded-2xl" />)}
            </div>
          ) : isError ? (
            <ErrorState title={t('calendar.error', 'Could not load your calendar')} />
          ) : moments.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-accent">
                <CalendarHeart className="size-8 text-primary" aria-hidden="true" />
              </span>
              <p className="text-base font-semibold text-foreground">{t('calendar.empty', 'No upcoming moments yet')}</p>
              <p className="max-w-xs text-sm text-muted-foreground">{t('calendar.empty_sub', 'Add a birthday or personal date to get started.')}</p>
            </div>
          ) : (
            <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-2.5">
              {moments.map((moment) => (
                <CalendarMomentCard
                  key={`${moment.type}:${moment.id}`}
                  moment={moment}
                  onDelete={session ? handleDelete : undefined}
                  onEdit={session && moment.type === 'personal_date' ? handleEdit : undefined}
                />
              ))}
            </motion.div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Fixed "+ Add date" action — matches this app's own established
          fixed-bottom-CTA pattern (e.g. Gift Detail's own mobile CTA bar). */}
      <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-4 lg:bottom-4">
        <div className="mx-auto max-w-lg">
          <button
            type="button"
            onClick={handleAddDate}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground shadow-lg transition-transform hover:scale-[1.01] active:scale-95"
          >
            <Plus className="size-4" aria-hidden="true" /> {t('calendar.add_date', 'Add an occasion')}
          </button>
        </div>
      </div>

      {session && <AddPersonalDateSheet open={addOpen} onOpenChange={setAddOpen} editingDate={editingDate} defaultDate={newDateDefault} />}
      {session && <HolidayPreferencesSheet open={holidaysOpen} onOpenChange={setHolidaysOpen} />}
      {session && <PeopleSheet open={peopleOpen} onOpenChange={setPeopleOpen} />}
      {session && <RemindersSheet open={remindersOpen} onOpenChange={setRemindersOpen} />}
    </div>
  );
}
