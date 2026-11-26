'use client';

/**
 * Gift Calendar - add / edit an occasion (LocalGifts 1.0 section 9, refined by the client brief of 26 Nov 2026, page 4). ONE sheet that adapts to
 * the occasion chosen at the top:
 *  - four suggestions (Verjaardag, Jubileum and the two next annual occasions) + "Meer gelegenheden": a searchable list of all library occasions
 *    and the customer's own personal occasions, grouped Persoonlijk / Jaarlijks, alphabetical in the active language, "Zelf invullen" last;
 *  - a personal occasion needs a person (pick one you already added, or add a new one: people are created once and reused), an editable date and
 *    "Jaarlijks herhalen";
 *  - an annual library occasion uses the library date and repeats by itself; adding it = following it (it shows in your calendar) with its own
 *    reminders (v1: no person links on annual occasions);
 *  - "Zelf invullen": a name, personal or annual, its date and recurrence (private to the customer);
 *  - "Herinner mij": one inline multi-select, saved with the occasion.
 * Requires a real account by construction - only mounted for a signed-in customer (CalendarScreen gates the "Add" actions).
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Search, PenLine } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCreatePersonalDate, useUpdatePersonalDate, usePeopleQuery, usePersonalDatesQuery, useReminderSettingsQuery } from '@/hooks/useGiftCalendar';
import { useOccasionLibraryQuery, useFollowHoliday, offsetsOf } from '@/hooks/useGiftCalendarAdd';
import { RELATIONSHIP_KEYS } from '@/lib/calendarGive';
import { ReminderOffsetsField } from './ReminderOffsetsField';

const TODAY = new Date().toISOString().slice(0, 10);
const NEW_PERSON = '__new__';
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Pill({ selected, onClick, children, testId, className }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-navy hover:bg-muted/50',
        className
      )}
    >
      {selected && <Check className="size-3.5" aria-hidden="true" />}
      {children}
    </button>
  );
}

function Switch({ checked, onChange, labelledBy, testId }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      data-testid={testId}
      className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2', checked ? 'bg-primary' : 'bg-muted')}
    >
      <span className={cn('absolute left-0 top-0.5 size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </button>
  );
}

/** Same occasion? (a selection is { type: 'personal', kind, label } | { type: 'annual', id } | { type: 'custom' }) */
const sameOcc = (a, b) => !!a && !!b && a.type === b.type && (a.type === 'annual' ? a.id === b.id : a.type === 'custom' || (a.kind === b.kind && (a.label ?? '') === (b.label ?? '')));

function OptionRow({ o, occ, onChoose, t, shortDate }) {
  const selected = sameOcc(o.occ, occ);
  return (
    <li>
      <button
        type="button"
        onClick={() => onChoose(o.occ)}
        aria-pressed={selected}
        data-testid={`occ-option-${o.key}`}
        className={cn('flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', selected ? 'bg-primary/10 font-semibold text-navy' : 'text-navy hover:bg-muted/50')}
      >
        <span className="min-w-0 flex-1 truncate" data-testid="occ-option-name">{o.name}</span>
        {o.holiday && !o.holiday.is_default && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{t('calendar.occ.optional_badge', 'Optional')}</span>}
        {o.holiday && <span className="shrink-0 text-xs text-muted-foreground">{shortDate(o.holiday)}</span>}
        {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
      </button>
    </li>
  );
};

export function AddPersonalDateSheet({ open, onOpenChange, editingDate, defaultDate }) {
  const { t, locale } = useLocalization();
  const createDate = useCreatePersonalDate();
  const updateDate = useUpdatePersonalDate();
  const followHoliday = useFollowHoliday();
  const { data: people = [] } = usePeopleQuery();
  const { data: library = [] } = useOccasionLibraryQuery();
  const { data: personalDates = [] } = usePersonalDatesQuery();
  const { data: reminderSettings } = useReminderSettingsQuery();
  const defaultTiming = reminderSettings?.reminder_timing;

  const [occ, setOcc] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [personChoice, setPersonChoice] = useState(null); // a person id, NEW_PERSON, or null (not chosen yet)
  const [newName, setNewName] = useState('');
  const [relationship, setRelationship] = useState(null);
  const [customName, setCustomName] = useState('');
  const [customScope, setCustomScope] = useState('personal');
  const [occasionDate, setOccasionDate] = useState(TODAY);
  const [recurrence, setRecurrence] = useState('yearly');
  const [offsets, setOffsets] = useState([7]);
  const [error, setError] = useState(null);
  // Clicking a day on the grid already picked the date: whatever was selected there is what gets used.
  const [dateLocked, setDateLocked] = useState(false);

  // Reset the form each time the sheet opens (it stays mounted while closed for its close animation, so there is no remount to key off).
  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    const e = editingDate;
    const ownAnnual = e && e.person_id === null;
    if (!e) setOcc(null);
    else if (ownAnnual) setOcc({ type: 'custom' });
    else if (e.kind === 'other') setOcc({ type: 'personal', kind: 'other', label: e.occasion_label ?? '' });
    else setOcc({ type: 'personal', kind: e.kind ?? 'birthday' });
    setCustomScope(ownAnnual ? 'annual' : 'personal');
    setCustomName(ownAnnual ? (e.occasion_label ?? e.name ?? '') : '');
    setMoreOpen(false);
    setSearch('');
    setPersonChoice(e?.person_id ?? (e && !ownAnnual ? NEW_PERSON : null));
    setNewName(e && !e.person_id && !ownAnnual ? (e.name ?? '') : '');
    setRelationship(null);
    setOccasionDate(e?.occasion_date ?? defaultDate ?? TODAY);
    setRecurrence(e?.recurrence ?? 'yearly');
    setOffsets(offsetsOf(e, defaultTiming));
    setError(null);
    setDateLocked(!e && !!defaultDate);
    /* eslint-enable react-hooks/set-state-in-effect */
    // The default reminder only seeds a fresh form; a settings refetch must not reset what the customer is filling in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingDate, defaultDate]);

  const nameOf = (h) => (locale === 'nl' ? h.name_nl : h.name_en);
  const sortName = (a, b) => a.name.localeCompare(b.name, locale === 'nl' ? 'nl' : 'en', { sensitivity: 'base' });

  // Personal occasions: Verjaardag, Jubileum and the customer's own named ones (one entry per name).
  const personalOptions = useMemo(() => {
    const own = new Map();
    for (const d of personalDates) {
      const label = (d.occasion_label ?? '').trim();
      if (d.person_id !== null && d.kind === 'other' && label && !own.has(fold(label))) own.set(fold(label), label);
    }
    return [
      { key: 'kind-birthday', occ: { type: 'personal', kind: 'birthday' }, name: t('calendar.occ.birthday', 'Birthday') },
      { key: 'kind-anniversary', occ: { type: 'personal', kind: 'anniversary' }, name: t('calendar.occ.anniversary', 'Anniversary') },
      ...[...own.values()].map((label) => ({ key: `label-${fold(label)}`, occ: { type: 'personal', kind: 'other', label }, name: label })),
    ].sort(sortName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personalDates, locale, t]);

  const annualOptions = useMemo(
    () => (editingDate ? [] : library.map((h) => ({ key: `hol-${h.id}`, occ: { type: 'annual', id: h.id }, name: nameOf(h), holiday: h })).sort(sortName)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [library, locale, editingDate]
  );

  // Four suggestions: Verjaardag, Jubileum and the two next annual catalogue occasions.
  const suggestions = useMemo(() => {
    const upcoming = editingDate ? [] : [...library].filter((h) => h.in_catalogue !== false && h.next_date).sort((a, b) => a.next_date.localeCompare(b.next_date)).slice(0, 2);
    return [
      personalOptions.find((o) => o.key === 'kind-birthday'),
      personalOptions.find((o) => o.key === 'kind-anniversary'),
      ...upcoming.map((h) => annualOptions.find((o) => o.holiday.id === h.id)).filter(Boolean),
    ].filter(Boolean);
  }, [library, personalOptions, annualOptions, editingDate]);

  const q = fold(search.trim());
  const match = (o) => !q || fold(o.name).includes(q);
  const filteredPersonal = personalOptions.filter(match);
  const filteredAnnual = annualOptions.filter(match);

  const holiday = occ?.type === 'annual' ? library.find((h) => h.id === occ.id) : null;
  const isAnnualLibrary = !!holiday;
  const isCustom = occ?.type === 'custom';
  const needsPerson = occ?.type === 'personal' || (isCustom && customScope === 'personal');
  const isNewPerson = personChoice === NEW_PERSON;
  const selectedOption = [...personalOptions, ...annualOptions].find((o) => sameOcc(o.occ, occ));
  const extraChip = occ && !isCustom && !suggestions.some((o) => sameOcc(o.occ, occ)) ? selectedOption ?? (occ.type === 'personal' && occ.label ? { key: 'cur', occ, name: occ.label } : null) : null;

  function choose(next) {
    setOcc(next);
    setError(null);
    setMoreOpen(false);
    setSearch('');
    if (next.type === 'annual') {
      const h = library.find((x) => x.id === next.id);
      setOffsets(h?.followed && Array.isArray(h.reminder_offsets) ? [...h.reminder_offsets].sort((a, b) => b - a) : offsetsOf(null, defaultTiming));
    }
    if (next.type === 'personal' && next.kind === 'birthday') setRecurrence('yearly');
  }

  const fmt = (iso, withYear) => new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  const libraryDateLabel = (h) => (!h?.next_date ? null : h.end_date && h.end_date !== h.next_date ? `${fmt(h.next_date, false)} – ${fmt(h.end_date, true)}` : fmt(h.next_date, true));
  const shortDate = (h) => (!h?.next_date ? '' : new Date(`${h.next_date}T00:00:00.000Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }));
  const dateLabel = occasionDate
    ? new Date(`${occasionDate}T00:00:00.000Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    : '';
  const isSaving = createDate.isPending || updateDate.isPending || followHoliday.isPending;

  async function handleSave() {
    if (!occ) { setError(t('calendar.occ.choose_first', 'Choose an occasion first')); return; }
    if (isCustom && !customName.trim()) { setError(t('calendar.add.label_required', 'Name this occasion, e.g. Housewarming')); return; }
    if (needsPerson && !personChoice) { setError(t('calendar.occ.person_required', 'Select a person or add a new one')); return; }
    if (needsPerson && isNewPerson && !newName.trim()) { setError(t('calendar.add.name_required', 'Enter a name')); return; }
    if (!isAnnualLibrary && !occasionDate) { setError(t('calendar.add.date_required', 'Pick a date')); return; }
    setError(null);
    try {
      if (isAnnualLibrary) {
        await followHoliday.mutateAsync({ holidayId: holiday.id, reminderOffsets: offsets });
      } else {
        const label = isCustom ? customName.trim() : occ.kind === 'other' ? occ.label : undefined;
        const body = isCustom && customScope === 'annual'
          ? { scope: 'annual', kind: 'other', occasion_label: label, occasion_date: occasionDate, recurrence, reminder_offsets: offsets }
          : {
            ...(isNewPerson ? { name: newName.trim(), relationship: relationship ?? undefined } : { person_id: personChoice }),
            occasion_date: occasionDate,
            kind: isCustom ? 'other' : occ.kind,
            recurrence,
            occasion_label: label,
            reminder_offsets: offsets,
          };
        if (editingDate) await updateDate.mutateAsync({ dateId: editingDate.id, ...body });
        else await createDate.mutateAsync(body);
      }
      onOpenChange(false);
    } catch (err) {
      setError(err?.response?.data?.message || t('calendar.add.save_error', 'Could not save, please try again.'));
    }
  }

  const label_ = 'text-sm font-semibold text-navy';
  const hint = 'text-xs text-muted-foreground';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{editingDate ? t('calendar.add.edit_title', 'Edit occasion') : t('calendar.add.title', 'Add an occasion')}</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-5 p-5">
          {/* 1. Which occasion */}
          <div className="space-y-2" role="group" aria-labelledby="occ-kind-h">
            <h3 id="occ-kind-h" className={label_}>{t('calendar.occ.occasion', 'Occasion')}</h3>
            <div className="flex flex-wrap gap-2" data-testid="occ-suggestions">
              {suggestions.map((o) => (
                <Pill key={o.key} selected={sameOcc(o.occ, occ)} onClick={() => choose(o.occ)} testId={`occ-suggestion-${o.key}`}>{o.name}</Pill>
              ))}
              {extraChip && <Pill selected onClick={() => {}} testId="occ-selected-extra">{extraChip.name}</Pill>}
              {isCustom && <Pill selected onClick={() => {}} testId="occ-selected-custom"><PenLine className="size-3.5" aria-hidden="true" /> {t('calendar.occ.custom', 'Enter your own')}</Pill>}
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                data-testid="occ-more"
                className="inline-flex min-h-10 items-center gap-1 rounded-full px-2 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {moreOpen ? t('calendar.occ.less', 'Fewer occasions') : t('calendar.occ.more', 'More occasions')}
                <ChevronDown className={cn('size-4 transition-transform', moreOpen && 'rotate-180')} aria-hidden="true" />
              </button>
            </div>

            {moreOpen && (
              <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-3" data-testid="occ-more-panel">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('calendar.occ.search_placeholder', 'Search, e.g. Christmas')} aria-label={t('calendar.occ.search', 'Search occasions')} className="pl-9" data-testid="occ-search" />
                </div>
                <div className="max-h-72 space-y-3 overflow-y-auto">
                  {filteredPersonal.length > 0 && (
                    <section data-testid="occ-group-personal">
                      <h4 className="px-3 pb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('calendar.occ.group_personal', 'Personal')}</h4>
                      <ul>{filteredPersonal.map((o) => <OptionRow key={o.key} o={o} occ={occ} onChoose={choose} t={t} shortDate={shortDate} />)}</ul>
                    </section>
                  )}
                  {filteredAnnual.length > 0 && (
                    <section data-testid="occ-group-annual">
                      <h4 className="px-3 pb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('calendar.occ.group_annual', 'Annual')}</h4>
                      <ul>{filteredAnnual.map((o) => <OptionRow key={o.key} o={o} occ={occ} onChoose={choose} t={t} shortDate={shortDate} />)}</ul>
                    </section>
                  )}
                  {filteredPersonal.length === 0 && filteredAnnual.length === 0 && <p className="px-3 text-sm text-muted-foreground">{t('calendar.occ.no_results', 'No occasions found.')}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => choose({ type: 'custom' })}
                  data-testid="occ-custom"
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-dashed border-border bg-background px-3 text-sm font-semibold text-navy hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <PenLine className="size-4 text-primary" aria-hidden="true" /> {t('calendar.occ.custom', 'Enter your own')}
                </button>
              </div>
            )}
          </div>

          {/* 2. Enter your own: name + personal or annual */}
          {isCustom && (
            <div className="space-y-3 rounded-2xl bg-muted/30 p-3.5" data-testid="occ-custom-panel">
              <div className="space-y-1.5">
                <label htmlFor="occ-custom-name" className={label_}>{t('calendar.occ.custom_name', 'Name of the occasion')}</label>
                <Input id="occ-custom-name" value={customName} maxLength={60} onChange={(e) => setCustomName(e.target.value)} placeholder={t('calendar.occ.custom_placeholder', 'e.g. Housewarming, Graduation')} data-testid="occ-custom-name" />
              </div>
              <div className="space-y-1.5" role="group" aria-labelledby="occ-custom-type-h">
                <p id="occ-custom-type-h" className={label_}>{t('calendar.occ.custom_type', 'What kind of occasion?')}</p>
                <div className="grid grid-cols-2 gap-2">
                  {[['personal', t('calendar.occ.custom_personal', 'Personal'), t('calendar.occ.custom_personal_hint', '')], ['annual', t('calendar.occ.custom_annual', 'Annual'), t('calendar.occ.custom_annual_hint', '')]].map(([key, title, sub]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={customScope === key}
                      onClick={() => setCustomScope(key)}
                      data-testid={`occ-custom-scope-${key}`}
                      className={cn('rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', customScope === key ? 'border-primary bg-primary/5' : 'border-border bg-background')}
                    >
                      <span className="block text-sm font-semibold text-navy">{title}</span>
                      <span className="block text-[11px] leading-snug text-muted-foreground">{sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. Who it is for (personal occasions) */}
          {needsPerson && (
            <div className="space-y-2" role="group" aria-labelledby="occ-person-h">
              <h3 id="occ-person-h" className={label_}>{t('calendar.occ.who', 'Who is it for?')}</h3>
              {people.length > 0 && <p className={hint}>{t('calendar.occ.select_person', 'Select a person')}</p>}
              <div className="flex flex-wrap gap-2">
                {people.map((p) => (
                  <Pill key={p.id} selected={personChoice === p.id} onClick={() => { setPersonChoice(p.id); setError(null); }} testId={`occ-person-${p.id}`}>{p.name}</Pill>
                ))}
                <Pill selected={isNewPerson} onClick={() => { setPersonChoice(NEW_PERSON); setError(null); }} testId="occ-person-new">
                  {t('calendar.occ.add_person', '+ Add a new person')}
                </Pill>
              </div>
              {isNewPerson && (
                <div className="space-y-3 rounded-2xl bg-muted/30 p-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="occ-name" className={label_}>{t('calendar.add.name', 'Name')}</label>
                    <Input id="occ-name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder={t('calendar.add.name_placeholder', 'e.g. Mom, Sarah')} data-testid="occ-name" />
                  </div>
                  <div className="space-y-1.5">
                    <p className={label_}>{t('calendar.add.relationship', 'How do you know them?')} <span className="font-normal text-muted-foreground">({t('calendar.add.optional', 'optional')})</span></p>
                    <div className="flex flex-wrap gap-2">
                      {RELATIONSHIP_KEYS.map((r) => (
                        <Pill key={r} selected={relationship === r} onClick={() => setRelationship(relationship === r ? null : r)} testId={`occ-rel-${r}`}>{t(`calendar.rel.${r}`, r)}</Pill>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {occ && (
            <>
              {/* 4. Date */}
              <div className="space-y-1.5">
                <label htmlFor="occ-date" className={label_}>{t('calendar.occ.date', 'Date')}</label>
                {isAnnualLibrary ? (
                  <div className="rounded-xl border border-border bg-muted/20 px-3 py-2.5" data-testid="occ-library-date">
                    <span className="text-sm font-semibold text-navy">{libraryDateLabel(holiday) ?? t('calendar.occ.no_date', 'No date known yet for this year')}</span>
                    <span className="block text-xs text-muted-foreground">{t('calendar.occ.library_date', 'Date from the calendar')}</span>
                  </div>
                ) : dateLocked ? (
                  <div className="rounded-xl border border-border bg-muted/20 px-3 py-2.5"><span className="text-sm font-semibold capitalize text-navy">{dateLabel}</span></div>
                ) : (
                  <Input id="occ-date" type="date" value={occasionDate} onChange={(e) => setOccasionDate(e.target.value)} data-testid="occ-date" />
                )}
              </div>

              {/* 5. Repeat yearly */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5" data-testid="occ-repeat-row">
                <div className="min-w-0">
                  <p id="occ-repeat-h" className={label_}>{t('calendar.occ.repeat', 'Repeat yearly')}</p>
                  <p className={hint} data-testid="occ-repeat-hint">
                    {isAnnualLibrary ? t('calendar.occ.repeat_auto', 'Automatic, every year') : recurrence === 'yearly' ? t('calendar.occ.repeat_on', 'Comes back every year') : t('calendar.occ.repeat_off', 'Only on this date')}
                  </p>
                </div>
                {!isAnnualLibrary && <Switch checked={recurrence === 'yearly'} onChange={(on) => setRecurrence(on ? 'yearly' : 'once')} labelledBy="occ-repeat-h" testId="occ-repeat" />}
              </div>

              {/* 6. Remind me */}
              <ReminderOffsetsField value={offsets} onChange={setOffsets} />
            </>
          )}

          {error && <p className="text-sm font-medium text-destructive" role="alert" data-testid="occ-error">{error}</p>}

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            data-testid="occ-save"
            className="flex w-full items-center justify-center rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.01] active:scale-95 disabled:opacity-60"
          >
            {isSaving ? t('calendar.add.saving', 'Saving…') : t('calendar.occ.save', 'Save')}
          </button>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
