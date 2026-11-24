'use client';

/**
 * Gift Calendar - add / edit an OCCASION for a PERSON (LocalGifts 1.0 section 9). A person is created once and reused: pick someone you already
 * added, or add a new person (name + how you know them), then choose the occasion (birthday, anniversary or another one you name), its date,
 * whether it repeats every year or happens once, and when to be reminded. Requires a real account by construction - this sheet is only mounted
 * for a signed-in customer (CalendarScreen gates the "Add" actions).
 */
import { useState, useEffect } from 'react';
import { Check, UserPlus } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCreatePersonalDate, useUpdatePersonalDate, usePeopleQuery } from '@/hooks/useGiftCalendar';
import { OCCASION_KINDS, RELATIONSHIP_KEYS, REMINDER_OPTIONS } from '@/lib/calendarGive';

const TODAY = new Date().toISOString().slice(0, 10);
const NEW_PERSON = '__new__';

function Pill({ selected, onClick, children, testId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-navy hover:bg-muted/50'
      )}
    >
      {selected && <Check className="size-3.5" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function AddPersonalDateSheet({ open, onOpenChange, editingDate, defaultDate }) {
  const { t, locale } = useLocalization();
  const createDate = useCreatePersonalDate();
  const updateDate = useUpdatePersonalDate();
  const { data: people = [] } = usePeopleQuery();

  const [personChoice, setPersonChoice] = useState(NEW_PERSON); // a person id, or NEW_PERSON
  const [newName, setNewName] = useState('');
  const [relationship, setRelationship] = useState(null);
  const [kind, setKind] = useState('birthday');
  const [label, setLabel] = useState('');
  const [occasionDate, setOccasionDate] = useState(TODAY);
  const [recurrence, setRecurrence] = useState('yearly');
  const [reminder, setReminder] = useState(''); // '' = the customer's default
  const [error, setError] = useState(null);
  // Clicking a day on the grid already picked the date: whatever was selected there is what gets used.
  const [dateLocked, setDateLocked] = useState(false);

  // Reset the form each time the sheet opens (it stays mounted while closed for its close animation, so there is no remount to key off).
  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setPersonChoice(editingDate?.person_id ?? NEW_PERSON); // adding: pick someone you already added, or add a new person
    setNewName(editingDate && !editingDate.person_id ? (editingDate.name ?? '') : '');
    setRelationship(null);
    setKind(editingDate?.kind ?? 'birthday');
    setLabel(editingDate?.kind === 'other' ? (editingDate?.occasion_label ?? '') : '');
    setOccasionDate(editingDate?.occasion_date ?? defaultDate ?? TODAY);
    setRecurrence(editingDate?.recurrence ?? 'yearly');
    setReminder(editingDate?.reminder_timing ?? '');
    setError(null);
    setDateLocked(!editingDate && !!defaultDate);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, editingDate, defaultDate]);

  const dateLabel = occasionDate
    ? new Date(`${occasionDate}T00:00:00.000Z`).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    : '';
  const isSaving = createDate.isPending || updateDate.isPending;
  const isNewPerson = personChoice === NEW_PERSON;

  async function handleSave() {
    if (isNewPerson && !newName.trim()) { setError(t('calendar.add.name_required', 'Enter a name')); return; }
    if (kind === 'other' && !label.trim()) { setError(t('calendar.add.label_required', 'Name this occasion, e.g. Housewarming')); return; }
    if (!occasionDate) { setError(t('calendar.add.date_required', 'Pick a date')); return; }
    setError(null);

    const body = {
      ...(isNewPerson ? { name: newName.trim(), relationship: relationship ?? undefined } : { person_id: personChoice }),
      occasion_date: occasionDate,
      kind,
      recurrence,
      occasion_label: kind === 'other' ? label.trim() : undefined,
      reminder_timing: reminder || null,
    };
    try {
      if (editingDate) await updateDate.mutateAsync({ dateId: editingDate.id, ...body });
      else await createDate.mutateAsync(body);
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
          <div className="space-y-2" role="group" aria-labelledby="occ-person-h">
            <h3 id="occ-person-h" className={label_}>{t('calendar.add.who', 'Who is it for?')}</h3>
            <div className="flex flex-wrap gap-2">
              {people.map((p) => (
                <Pill key={p.id} selected={personChoice === p.id} onClick={() => setPersonChoice(p.id)} testId={`occ-person-${p.id}`}>{p.name}</Pill>
              ))}
              <Pill selected={isNewPerson} onClick={() => setPersonChoice(NEW_PERSON)} testId="occ-person-new">
                <UserPlus className="size-3.5" aria-hidden="true" /> {t('calendar.add.new_person', 'New person')}
              </Pill>
            </div>
            {isNewPerson && (
              <div className="space-y-3 rounded-2xl bg-muted/30 p-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="occ-name" className={label_}>{t('calendar.add.name', 'Name')}</label>
                  <Input id="occ-name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder={t('calendar.add.name_placeholder', 'e.g. Mom, Sarah')} />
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

          <div className="space-y-2" role="group" aria-labelledby="occ-kind-h">
            <h3 id="occ-kind-h" className={label_}>{t('calendar.add.occasion', 'Occasion')}</h3>
            <div className="flex flex-wrap gap-2">
              {OCCASION_KINDS.map((k) => (
                <Pill key={k} selected={kind === k} onClick={() => setKind(k)} testId={`occ-kind-${k}`}>{t(`calendar.kind.${k}`, k)}</Pill>
              ))}
            </div>
            {kind === 'other' && (
              <Input id="occ-label" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder={t('calendar.add.occasion_placeholder', 'e.g. Housewarming, Graduation')} aria-label={t('calendar.add.occasion', 'Occasion')} />
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="occ-date" className={label_}>{t('calendar.add.date', 'Date')}</label>
            {dateLocked ? (
              <div className="rounded-xl border border-border bg-muted/20 px-3 py-2.5"><span className="text-sm font-semibold capitalize text-navy">{dateLabel}</span></div>
            ) : (
              <Input id="occ-date" type="date" value={occasionDate} onChange={(e) => setOccasionDate(e.target.value)} />
            )}
          </div>

          <div className="space-y-2" role="group" aria-labelledby="occ-repeat-h">
            <h3 id="occ-repeat-h" className={label_}>{t('calendar.add.repeat', 'Repeat')}</h3>
            <div className="flex gap-2">
              <Pill selected={recurrence === 'yearly'} onClick={() => setRecurrence('yearly')} testId="occ-repeat-yearly">{t('calendar.add.repeat_yearly', 'Every year')}</Pill>
              <Pill selected={recurrence === 'once'} onClick={() => setRecurrence('once')} testId="occ-repeat-once">{t('calendar.add.repeat_once', 'One time')}</Pill>
            </div>
            <p className={hint}>{recurrence === 'yearly' ? t('calendar.add.repeat_yearly_hint', 'It comes back every year, you never have to add this person again.') : t('calendar.add.repeat_once_hint', 'Only on this date.')}</p>
          </div>

          <div className="space-y-2" role="group" aria-labelledby="occ-reminder-h">
            <h3 id="occ-reminder-h" className={label_}>{t('calendar.add.reminder', 'Remind me')}</h3>
            <div className="flex flex-wrap gap-2">
              <Pill selected={reminder === ''} onClick={() => setReminder('')} testId="occ-reminder-default">{t('calendar.add.reminder_default', 'My default')}</Pill>
              {REMINDER_OPTIONS.map((r) => (
                <Pill key={r} selected={reminder === r} onClick={() => setReminder(r)} testId={`occ-reminder-${r}`}>{t(`calendar.reminder.${r}`, r)}</Pill>
              ))}
            </div>
          </div>

          {error && <p className="text-sm font-medium text-destructive" role="alert" data-testid="occ-error">{error}</p>}

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            data-testid="occ-save"
            className="flex w-full items-center justify-center rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.01] active:scale-95 disabled:opacity-60"
          >
            {isSaving ? t('calendar.add.saving', 'Saving…') : t('calendar.add.save', 'Save')}
          </button>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
