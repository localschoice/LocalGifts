'use client';

/**
 * Gift Calendar - "Add and manage people" (LocalGifts 1.0 section 9). Everyone you give to, created once: rename them, change how you know them,
 * or remove them (their occasions and reminders go with them; gifts you already bought are untouched). Adding an occasion for someone here never
 * needs them to be typed in again.
 */
import { useState } from 'react';
import { Pencil, Trash2, UserPlus } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { usePeopleQuery, useCreatePerson, useUpdatePerson, useDeletePerson } from '@/hooks/useGiftCalendar';
import { RELATIONSHIP_KEYS } from '@/lib/calendarGive';

function RelationshipPills({ value, onChange, t }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {RELATIONSHIP_KEYS.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={value === r}
          onClick={() => onChange(value === r ? null : r)}
          className={cn('min-h-9 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', value === r ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-navy hover:bg-muted/50')}
        >
          {t(`calendar.rel.${r}`, r)}
        </button>
      ))}
    </div>
  );
}

function PersonRow({ person, t }) {
  const update = useUpdatePerson();
  const remove = useDeletePerson();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const [relationship, setRelationship] = useState(person.relationship);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const count = person.occasions?.length ?? 0;

  async function save() {
    setError(null);
    try {
      await update.mutateAsync({ personId: person.id, name, relationship });
      setEditing(false);
    } catch (err) {
      setError(err?.response?.data?.message || t('calendar.people.save_error', 'Could not save.'));
    }
  }

  if (editing) {
    return (
      <li className="space-y-2.5 rounded-2xl bg-muted/30 p-3.5" data-testid="person-row-editing">
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label={t('calendar.add.name', 'Name')} data-testid="person-edit-name" />
        <RelationshipPills value={relationship} onChange={setRelationship} t={t} />
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setEditing(false); setName(person.name); setRelationship(person.relationship); setError(null); }} className="min-h-9 rounded-xl border border-border px-3 text-sm font-semibold text-navy">{t('calendar.people.cancel', 'Cancel')}</button>
          <button type="button" onClick={save} disabled={update.isPending || !name.trim()} data-testid="person-edit-save" className="min-h-9 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{t('calendar.add.save', 'Save')}</button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5" data-testid="person-row">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-navy" data-testid="person-name">{person.name}</p>
          <p className="text-xs text-muted-foreground">
            {person.relationship ? `${t(`calendar.rel.${person.relationship}`, person.relationship)} · ` : ''}
            {count === 1 ? t('calendar.people.one_occasion', '1 occasion') : t('calendar.people.n_occasions', '{n} occasions').replace('{n}', count)}
          </p>
        </div>
        <button type="button" onClick={() => setEditing(true)} aria-label={t('calendar.people.edit', 'Edit {name}').replace('{name}', person.name)} className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-navy"><Pencil className="size-4" aria-hidden="true" /></button>
        <button type="button" onClick={() => setConfirming(true)} aria-label={t('calendar.people.delete', 'Delete {name}').replace('{name}', person.name)} className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" aria-hidden="true" /></button>
      </div>
      {confirming && (
        <div role="alert" className="mt-3 space-y-2 rounded-xl bg-destructive/5 p-3 text-sm" data-testid="person-delete-confirm">
          <p className="font-medium text-navy">{count > 0 ? t('calendar.people.delete_warn', 'Delete {name} and their {n} occasion(s) and reminders? Gifts you already bought are not affected.').replace('{name}', person.name).replace('{n}', count) : t('calendar.people.delete_warn_none', 'Delete {name}?').replace('{name}', person.name)}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="min-h-9 rounded-xl border border-border px-3 text-sm font-semibold text-navy">{t('calendar.people.cancel', 'Cancel')}</button>
            <button type="button" onClick={() => remove.mutate(person.id, { onSuccess: () => setConfirming(false) })} disabled={remove.isPending} data-testid="person-delete-yes" className="min-h-9 rounded-xl bg-destructive px-4 text-sm font-bold text-white disabled:opacity-60">{t('calendar.people.delete_yes', 'Delete')}</button>
          </div>
        </div>
      )}
    </li>
  );
}

export function PeopleSheet({ open, onOpenChange }) {
  const { t } = useLocalization();
  const { data: people = [], isLoading } = usePeopleQuery();
  const create = useCreatePerson();
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState(null);
  const [error, setError] = useState(null);

  async function add() {
    if (!name.trim()) return;
    setError(null);
    try {
      const res = await create.mutateAsync({ name: name.trim(), relationship: relationship ?? undefined });
      if (res.already_existed) setError(t('calendar.people.exists', 'You already have {name}.').replace('{name}', res.name));
      else { setName(''); setRelationship(null); }
    } catch (err) {
      setError(err?.response?.data?.message || t('calendar.people.save_error', 'Could not save.'));
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{t('calendar.people.title', 'People')}</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-4 p-5">
          <div className="space-y-2.5 rounded-2xl bg-muted/30 p-3.5">
            <label htmlFor="new-person-name" className="text-sm font-semibold text-navy">{t('calendar.people.add', 'Add a person')}</label>
            <div className="flex gap-2">
              <Input id="new-person-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t('calendar.add.name_placeholder', 'e.g. Mom, Sarah')} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} data-testid="new-person-name" />
              <button type="button" onClick={add} disabled={create.isPending || !name.trim()} data-testid="new-person-add" className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"><UserPlus className="size-4" aria-hidden="true" />{t('calendar.people.add_btn', 'Add')}</button>
            </div>
            <RelationshipPills value={relationship} onChange={setRelationship} t={t} />
            {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
          </div>

          {isLoading ? null : people.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground" data-testid="people-empty">{t('calendar.people.empty', 'No one yet. Add the people you give gifts to once, then add their birthdays and other occasions.')}</p>
          ) : (
            <ul className="space-y-2.5" data-testid="people-list">
              {people.map((p) => <PersonRow key={p.id} person={p} t={t} />)}
            </ul>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
