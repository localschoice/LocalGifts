'use client';

/**
 * business.hours.exceptions (A4 screen 22) — dated exceptions, single date or inclusive range, Closed or adjusted hours, with the precedence
 * rule shown. Duplicates and overlaps are checked here for a quick message and refused again by the API and the database.
 */
import { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useDeleteException, useExceptions, useSaveException } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, ConfirmButton, Crumb, FormError, PrimaryButton, StatusPill } from '@/components/business/store/StoreChrome';
import { fill } from '@/lib/i18n/a4';

const BLANK = { kind: 'single', date: '', end_date: '', mode: 'closed', periods: [{ open: '10:00', close: '16:00' }], note: '' };

const isRange = (e) => !!e.end_date;
const periodsOf = (e) => (e.periods?.length ? e.periods : e.open_time ? [{ open: e.open_time.slice(0, 5), close: e.close_time.slice(0, 5) }] : []);
const formatPeriods = (periods) => periods.map((p) => `${p.open}–${p.close}`).join(', ');

function shortDate(dateStr, locale) {
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${dateStr}T00:00:00Z`));
}

function describeDates(e, locale) {
  return isRange(e) ? `${shortDate(e.date, locale)} – ${shortDate(e.end_date, locale)}` : shortDate(e.date, locale);
}

function findConflict(list, candidate, ignoreId) {
  const candidateRange = !!candidate.end_date;
  return (list ?? []).find((e) => {
    if (e.id === ignoreId || isRange(e) !== candidateRange) return false;
    return candidateRange ? candidate.date <= e.end_date && e.date <= candidate.end_date : e.date === candidate.date;
  });
}

function validate(form) {
  if (!form.date) return 'A4.hours.exceptions.date_required';
  if (form.kind === 'range') {
    if (!form.end_date) return 'A4.hours.exceptions.date_required';
    if (form.end_date <= form.date) return 'A4.hours.exceptions.end_before_start';
  }
  if (form.mode === 'adjusted') {
    if (form.periods.length === 0) return 'A4.hours.error.periods_required';
    for (const p of form.periods) if (!p.open || !p.close || p.open === p.close) return 'A4.hours.error.end_before_start';
    const sorted = [...form.periods].sort((a, b) => a.open.localeCompare(b.open));
    // The last period may end after midnight (close < open), as in weekly hours.
    for (let i = 0; i < sorted.length - 1; i += 1) if (sorted[i].close < sorted[i].open) return 'A4.hours.error.periods_overlap';
    for (let i = 1; i < sorted.length; i += 1) if (sorted[i].open < sorted[i - 1].close) return 'A4.hours.error.periods_overlap';
  }
  return null;
}

function ExceptionForm({ locationId, existing, editing, onDone }) {
  const { t, locale } = useBusinessLocalization();
  const saveException = useSaveException(locationId);
  const [form, setForm] = useState(editing ? {
    kind: isRange(editing) ? 'range' : 'single',
    date: editing.date,
    end_date: editing.end_date ?? '',
    mode: editing.closed ? 'closed' : 'adjusted',
    periods: periodsOf(editing).length ? periodsOf(editing) : BLANK.periods,
    note: editing.note ?? '',
  } : BLANK);
  const [error, setError] = useState(null);
  const update = (patch) => { setError(null); setForm((f) => ({ ...f, ...patch })); };

  function overlapMessage(conflict) {
    const base = t('A4.hours.exceptions.overlap_error', 'This exception overlaps an existing exception. Change the dates.');
    return conflict ? `${base} ${fill(t('A4.hours.exceptions.conflict_with', 'Existing exception: {dates}'), { dates: describeDates(conflict, locale) })}` : base;
  }

  async function submit(event) {
    event.preventDefault();
    const invalid = validate(form);
    if (invalid) return setError(t(invalid, ''));
    const payload = {
      date: form.date,
      end_date: form.kind === 'range' ? form.end_date : null,
      closed: form.mode === 'closed',
      periods: form.mode === 'closed' ? null : form.periods,
      note: form.note.trim() || null,
    };
    const conflict = findConflict(existing, payload, editing?.id);
    if (conflict) return setError(overlapMessage(conflict));
    try {
      await saveException.mutateAsync({ exceptionId: editing?.id, payload });
      onDone();
    } catch (e) {
      const data = e?.response?.data;
      if (data?.error === 'exception_overlap') setError(overlapMessage(data.conflict));
      else if (data?.errors?.end_date === 'range_too_long') setError(t('A4.hours.exceptions.range_too_long', 'A date range can be at most one year.'));
      else setError(data?.message ?? t('A4.common.error', 'Something went wrong. Please try again.'));
    }
    return undefined;
  }

  const pill = (active) => `flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`;

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3" data-testid="exception-form">
        <div className="flex gap-2" role="group" aria-label={t('A4.hours.exceptions.date', 'Date')}>
          <button type="button" aria-pressed={form.kind === 'single'} onClick={() => update({ kind: 'single', end_date: '' })} className={pill(form.kind === 'single')}>{t('A4.hours.exceptions.kind_single', 'Single date')}</button>
          <button type="button" aria-pressed={form.kind === 'range'} onClick={() => update({ kind: 'range' })} className={pill(form.kind === 'range')}>{t('A4.hours.exceptions.kind_range', 'Date range')}</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-semibold text-navy">
            {form.kind === 'range' ? t('A4.hours.exceptions.start_date', 'First day') : t('A4.hours.exceptions.date', 'Date')}
            <Input type="date" value={form.date} onChange={(e) => update({ date: e.target.value })} className="mt-1 h-10" />
          </label>
          {form.kind === 'range' && (
            <label className="block text-xs font-semibold text-navy">
              {t('A4.hours.exceptions.end_date', 'Last day')}
              <Input type="date" value={form.end_date} min={form.date || undefined} onChange={(e) => update({ end_date: e.target.value })} className="mt-1 h-10" />
            </label>
          )}
        </div>
        <div className="flex gap-2" role="group" aria-label={t('A4.hours.title', 'Opening hours')}>
          <button type="button" aria-pressed={form.mode === 'closed'} onClick={() => update({ mode: 'closed' })} className={pill(form.mode === 'closed')}>{t('A4.hours.exceptions.temp_closed', 'Temporarily closed')}</button>
          <button type="button" aria-pressed={form.mode === 'adjusted'} onClick={() => update({ mode: 'adjusted' })} className={pill(form.mode === 'adjusted')}>{t('A4.hours.exceptions.adjusted', 'Adjusted hours')}</button>
        </div>
        {form.mode === 'adjusted' && (
          <div className="space-y-2">
            {form.periods.map((period, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input type="time" aria-label={t('A4.hours.from', 'From')} value={period.open} onChange={(e) => update({ periods: form.periods.map((p, i) => (i === index ? { ...p, open: e.target.value } : p)) })} className="h-10" />
                <span className="text-xs text-muted-foreground">–</span>
                <Input type="time" aria-label={t('A4.hours.to', 'To')} value={period.close} onChange={(e) => update({ periods: form.periods.map((p, i) => (i === index ? { ...p, close: e.target.value } : p)) })} className="h-10" />
                {form.periods.length > 1 && (
                  <button type="button" aria-label={t('A4.hours.remove_slot', 'Remove time period')} onClick={() => update({ periods: form.periods.filter((_, i) => i !== index) })} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><X className="size-4" aria-hidden="true" /></button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => update({ periods: [...form.periods, { open: form.periods.at(-1)?.close ?? '12:00', close: '22:00' }] })} className="flex items-center gap-1 text-xs font-bold text-primary">
              <Plus className="size-3.5" aria-hidden="true" /> {t('A4.hours.add_slot', 'Add time period')}
            </button>
          </div>
        )}
        <label className="block text-xs font-semibold text-navy">
          {t('A4.hours.exceptions.note', 'Note (optional)')}
          <Input value={form.note} maxLength={200} placeholder={t('A4.hours.exceptions.note_placeholder', 'For example: Christmas Day')} onChange={(e) => update({ note: e.target.value })} className="mt-1 h-10 font-normal" />
        </label>
        <FormError>{error}</FormError>
        <PrimaryButton busy={saveException.isPending} type="submit">{t('A4.hours.exceptions.save', 'Save exception')}</PrimaryButton>
        <button type="button" onClick={onDone} className="w-full py-1 text-sm font-semibold text-muted-foreground">{t('A4.common.cancel', 'Cancel')}</button>
      </form>
    </Card>
  );
}

export default function HourExceptionsPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: exceptions = [], isLoading, isError } = useExceptions(locationId);
  const deleteException = useDeleteException(locationId);
  const [editing, setEditing] = useState(null); // null, 'new', or an exception

  const sorted = [...exceptions].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.hours.exceptions', 'Special opening hours')} backHref="/business/more/hours" />
      <div className="space-y-4 p-4">
        <div>
          <Crumb>{t('A4.hours.manage_link', 'Opening hours')}</Crumb>
          <p className="mt-1 text-sm text-muted-foreground">{t('A4.hours.exceptions.subtitle', 'Add holidays and temporary changes. An exception replaces regular hours on the affected dates.')}</p>
        </div>

        {isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}

        {editing ? (
          <ExceptionForm key={editing === 'new' ? 'new' : editing.id} locationId={locationId} existing={exceptions} editing={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        ) : (
          <Card>
            <h2 className="mb-2 text-sm font-bold text-navy">{t('A4.hours.exceptions.scheduled', 'Scheduled exceptions')}</h2>
            {isLoading && <Skeleton className="h-16 w-full rounded-xl" />}
            {!isLoading && sorted.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t('A4.hours.exceptions.empty', 'No exceptions scheduled.')}</p>}
            <ul className="divide-y divide-border">
              {sorted.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-3" data-testid="exception-row">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-navy">{describeDates(e, locale)}</p>
                    {e.note && <p className="truncate text-xs text-navy/80">{e.note}</p>}
                    <p className="text-xs text-muted-foreground">
                      {e.closed ? t('A4.hours.closed', 'Closed') : `${t('A4.hours.exceptions.adjusted', 'Adjusted hours')} · ${formatPeriods(periodsOf(e))}`}
                    </p>
                  </div>
                  {isRange(e) && <StatusPill tone="info">{t('A4.hours.exceptions.kind_range', 'Date range')}</StatusPill>}
                  <button type="button" aria-label={t('A4.common.edit', 'Edit')} onClick={() => setEditing(e)} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy"><Pencil className="size-4" aria-hidden="true" /></button>
                  <ConfirmButton label={t('A4.hours.exceptions.remove', 'Remove exception')} question={t('A4.hours.exceptions.confirm_remove', 'Remove this exception?')} busy={deleteException.isPending} onConfirm={() => deleteException.mutateAsync(e.id)} className="flex size-8 items-center justify-center rounded-lg border border-border text-destructive">
                    <Trash2 className="size-4" aria-hidden="true" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card className="border-amber-200 bg-amber-50/60">
          <p className="text-sm font-bold text-navy">{t('A4.hours.exceptions.precedence', 'Single date overrides date range; date range overrides weekly hours')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('A4.hours.exceptions.rule', 'Duplicate single-day entries or overlapping date ranges are not allowed. Times use the business location time zone.')}</p>
        </Card>

        {!editing && <PrimaryButton onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden="true" /> {t('A4.hours.exceptions.add', 'Add exception')}</PrimaryButton>}
        <Link href="/business/more/hours" className="flex items-center justify-center gap-1 rounded-xl border border-border py-3 text-sm font-bold text-navy">
          <ChevronLeft className="size-4" aria-hidden="true" /> {t('A4.hours.exceptions.back', 'Back to opening hours')}
        </Link>
      </div>
    </div>
  );
}
