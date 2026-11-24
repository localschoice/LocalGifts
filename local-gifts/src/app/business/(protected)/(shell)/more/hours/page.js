'use client';

/**
 * business.hours (A4 screen 12) — seven independent days per location, each Closed or with one or more time periods. The server validates
 * the same rules (BACKEND/lib/openingHours.js); the checks here only give a merchant the message sooner.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight, Plus, X } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useHours, useSaveHours } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Crumb, FormError, PrimaryButton, ReviewNote, SaveBar, SavedNote, StatusPill } from '@/components/business/store/StoreChrome';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { fill } from '@/lib/i18n/a4';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

// Same rules as BACKEND/lib/openingHours.js validatePeriods: the day's LAST period may end after midnight (e.g. 22:00-02:00).
function validateDay(periods) {
  for (const p of periods) {
    if (!p.open || !p.close) return 'invalid_time';
    if (p.open === p.close) return 'end_before_start';
  }
  const sorted = [...periods].sort((a, b) => a.open.localeCompare(b.open));
  for (let i = 0; i < sorted.length - 1; i += 1) if (sorted[i].close < sorted[i].open) return 'periods_overlap';
  for (let i = 1; i < sorted.length; i += 1) if (sorted[i].open < sorted[i - 1].close) return 'periods_overlap';
  return null;
}

/** An overnight end may not run into the next day's first opening. */
function overlapsNextDay(periods, nextPeriods) {
  const last = [...periods].sort((a, b) => a.open.localeCompare(b.open)).at(-1);
  const first = [...nextPeriods].sort((a, b) => a.open.localeCompare(b.open))[0];
  return !!last && !!first && last.close < last.open && first.open < last.close;
}

function timeZones(current) {
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return zones.includes(current) ? zones : [current, ...zones];
}

function HoursForm({ locationId, initial }) {
  const { t } = useBusinessLocalization();
  const { data: session } = useBusinessSession();
  const reviewed = session?.onboarding_status === 'live';
  const saveHours = useSaveHours(locationId);
  const [weekly, setWeekly] = useState(initial.weekly_hours && typeof initial.weekly_hours === 'object' ? initial.weekly_hours : {}); // never crash on a missing week
  const [timezone, setTimezone] = useState(initial.timezone || 'Europe/Amsterdam');
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState(null);
  const zones = useMemo(() => timeZones(initial.timezone || 'Europe/Amsterdam'), [initial.timezone]);

  const dayErrors = Object.fromEntries(DAYS.map((d, i) => [d,
    validateDay(weekly[d] ?? []) || (overlapsNextDay(weekly[d] ?? [], weekly[DAYS[(i + 1) % 7]] ?? []) ? 'overlaps_next_day' : null)]));
  const hasErrors = Object.values(dayErrors).some(Boolean);

  const setDay = (day, periods) => { setSaved(false); setWeekly((w) => ({ ...w, [day]: periods })); };

  async function save() {
    setFormError(null);
    setSaved(false);
    if (hasErrors) return;
    try {
      await saveHours.mutateAsync({ weekly_hours: weekly, timezone });
      setSaved(true);
    } catch (error) {
      setFormError(error?.response?.data?.message ?? t('A4.common.error', 'Something went wrong. Please try again.'));
    }
  }

  return (
    <>
      <div className="space-y-4 p-4">
        <div>
          <Crumb>{t('shell.more.title', 'More')} · {t('shell.more.items.profile', 'Business profile')}</Crumb>
          <p className="mt-1 text-sm text-muted-foreground">{t('A4.hours.subtitle', 'Set opening hours for each day. Visitors will see them on your Store Page.')}</p>
          {reviewed && !initial.pending_review && <p className="mt-1 text-xs text-muted-foreground">{t('onboarding.profileChange.reviewHint', 'LocalGifts reviews changes here before customers see them.')}</p>}
        </div>
        {initial.pending_review && <ReviewNote data-testid="hours-review-note">{t('onboarding.profileChange.hoursNote', 'These opening hours are waiting for review. Customers still see your current hours. A temporary change can go in Special opening hours, which apply right away.')}</ReviewNote>}

        <Card>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-navy">{t('A4.hours.regular', 'Regular opening hours')}</h2>
              <p className="text-xs text-muted-foreground">{t('A4.hours.regular_help', 'Configure each day separately · Closed days supported')}</p>
            </div>
          </div>

          <ul className="divide-y divide-border">
            {DAYS.map((day) => {
              const periods = weekly[day] ?? [];
              const dayLabel = t(`A4.day.${day}`, day);
              const isOpen = periods.length > 0;
              return (
                <li key={day} className="py-3" data-testid={`hours-${day}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="w-24 text-sm font-semibold text-navy">{dayLabel}</span>
                    {!isOpen && <StatusPill>{t('A4.hours.closed', 'Closed')}</StatusPill>}
                    <Switch
                      checked={isOpen}
                      aria-label={fill(t('A4.hours.open_toggle', 'Open on {day}'), { day: dayLabel })}
                      onCheckedChange={(on) => setDay(day, on ? [{ open: '10:00', close: '17:00' }] : [])}
                      className="ml-auto"
                    />
                  </div>
                  {isOpen && (
                    <div className="mt-2 space-y-2">
                      {periods.map((period, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <Input type="time" aria-label={`${dayLabel} ${t('A4.hours.from', 'From')}`} value={period.open} onChange={(e) => setDay(day, periods.map((p, i) => (i === index ? { ...p, open: e.target.value } : p)))} className="h-10" />
                          <span className="text-xs text-muted-foreground">–</span>
                          <Input type="time" aria-label={`${dayLabel} ${t('A4.hours.to', 'To')}`} value={period.close} onChange={(e) => setDay(day, periods.map((p, i) => (i === index ? { ...p, close: e.target.value } : p)))} className="h-10" />
                          {periods.length > 1 && (
                            <button type="button" aria-label={t('A4.hours.remove_slot', 'Remove time period')} onClick={() => setDay(day, periods.filter((_, i) => i !== index))} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><X className="size-4" aria-hidden="true" /></button>
                          )}
                        </div>
                      ))}
                      <button type="button" onClick={() => setDay(day, [...periods, { open: periods.at(-1).close, close: '22:00' }])} className="flex items-center gap-1 text-xs font-bold text-primary">
                        <Plus className="size-3.5" aria-hidden="true" /> {t('A4.hours.add_slot', 'Add time period')}
                      </button>
                      {dayErrors[day] && <p role="alert" className="text-xs font-medium text-destructive">{t(`A4.hours.error.${dayErrors[day]}`, '')}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="bg-muted/30">
          <p className="text-sm font-bold text-navy">{t('A4.hours.two_slots_title', 'Two time slots in one day?')}</p>
          <p className="text-xs text-muted-foreground">{t('A4.hours.two_slots_help', 'For example 12:00–15:00 and 17:00–22:00.')}</p>
        </Card>

        <Card>
          <label className="block text-sm font-bold text-navy">
            {t('A4.hours.timezone', 'Time zone')}
            <select value={timezone} onChange={(e) => { setSaved(false); setTimezone(e.target.value); }} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm font-normal">
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
        </Card>

        <Link href="/business/more/hours/exceptions" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <CalendarDays className="size-5 text-primary" aria-hidden="true" />
          <span className="flex-1">
            <span className="block text-sm font-bold text-navy">{t('A4.hours.exceptions', 'Special opening hours')}</span>
            <span className="block text-xs text-muted-foreground">{t('A4.hours.manage_exceptions', 'Holidays and temporary changes')}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
      </div>

      <SaveBar>
        <FormError>{formError}</FormError>
        <SavedNote show={saved} />
        <PrimaryButton busy={saveHours.isPending} disabled={hasErrors} onClick={save}>{t('A4.hours.save', 'Save opening hours')}</PrimaryButton>
        <p className="text-center text-xs text-muted-foreground">{t('A4.hours.applies', 'Changes apply to this business location.')}</p>
      </SaveBar>
    </>
  );
}

export default function BusinessHoursPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data, isLoading, isError } = useHours(locationId);

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.hours.title', 'Opening hours')} backHref="/business/more" />
      {isError && <div className="p-4"><FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError></div>}
      {(isLoading || !locationId) && <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)}</div>}
      {data && <HoursForm key={locationId} locationId={locationId} initial={data} />}
    </div>
  );
}
