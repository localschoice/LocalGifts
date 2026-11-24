'use client';

/**
 * A4 shared photo manager for the gallery (screen 23) and the Photo Menu (screen 26): upload several files, set a category, reorder by
 * drag and drop or with the arrow buttons (the keyboard and touch alternative), replace, and remove with confirmation. Owns no data: the
 * page passes its photos and async actions. Every rule is enforced again on the server.
 */
import { useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Loader2, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { fill } from '@/lib/i18n/a4';
import { ConfirmButton, FormError, StatusPill } from './StoreChrome';

const ACCEPT = 'image/jpeg,image/png,image/webp';

function uploadError(error, file, t) {
  const code = error?.response?.data?.error;
  const reason = t(`A4.gallery.error.${code}`, '') || error?.response?.data?.message || t('A4.common.error', 'Something went wrong. Please try again.');
  return fill(t('A4.gallery.upload_failed', '{name} could not be uploaded: {reason}'), { name: file.name, reason });
}

function CategoryField({ value, listId, onSave }) {
  const { t } = useBusinessLocalization();
  const [draft, setDraft] = useState(value);
  const [baseline, setBaseline] = useState(value);
  if (value !== baseline) { setBaseline(value); setDraft(value); }
  return (
    <label className="block text-xs font-semibold text-navy">
      {t('A4.gallery.category', 'Category')}
      <Input
        value={draft}
        list={listId}
        maxLength={60}
        placeholder={t('A4.gallery.category_placeholder', 'For example: Interior')}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft.trim() !== value) onSave(draft.trim()); }}
        className="mt-1 h-9 text-sm font-normal"
      />
    </label>
  );
}

export function PhotoManager({ photos, categories, countLabel, addLabel, altLabel, positionLabel, pendingLabel, onUpload, onUpdate, onReorder, onReplace, onRemove, onSetMain, testId }) {
  const { t } = useBusinessLocalization();
  const listId = useId();
  const addInput = useRef(null);
  const replaceInput = useRef(null);
  const replaceTarget = useRef(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(null);

  async function handleFiles(fileList) {
    const files = [...(fileList ?? [])];
    if (files.length === 0) return;
    setBusy(true);
    setErrors([]);
    const failures = [];
    for (const file of files) {
      try {
        await onUpload(file);
      } catch (error) {
        failures.push(uploadError(error, file, t));
      }
    }
    setErrors(failures);
    setBusy(false);
  }

  async function run(action, file) {
    setErrors([]);
    try {
      await action();
    } catch (error) {
      setErrors([file ? uploadError(error, file, t) : (error?.response?.data?.message ?? t('A4.common.error', 'Something went wrong. Please try again.'))]);
    }
  }

  function move(from, to) {
    if (to < 0 || to >= photos.length || from === to) return;
    const next = [...photos];
    const [photo] = next.splice(from, 1);
    next.splice(to, 0, photo);
    run(() => onReorder(next));
  }

  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">{countLabel}</span>
        <button type="button" onClick={() => addInput.current?.click()} disabled={busy} className="flex items-center gap-1 text-sm font-bold text-primary disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />} {addLabel}
        </button>
        <input ref={addInput} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-label={addLabel} data-testid={`${testId}-input`} onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
        <input
          ref={replaceInput}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && replaceTarget.current) run(() => onReplace(replaceTarget.current, file), file);
            e.target.value = '';
          }}
        />
      </div>

      {errors.map((message) => <FormError key={message}>{message}</FormError>)}

      <datalist id={listId}>{categories.map((c) => <option key={c} value={c} />)}</datalist>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {photos.map((photo, index) => (
          <li
            key={photo.id}
            draggable
            onDragStart={() => setDragging(index)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (dragging !== null) move(dragging, index); setDragging(null); }}
            onDragEnd={() => setDragging(null)}
            className={`overflow-hidden rounded-2xl border border-border bg-card shadow-sm ${dragging === index ? 'opacity-50' : ''}`}
          >
            <div className="relative aspect-4/3 bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage links */}
              <img src={photo.url} alt={photo.alt || ''} className="size-full object-cover" />
              <span className="absolute left-2 top-2 flex size-7 cursor-grab items-center justify-center rounded-lg bg-black/55 text-white" aria-hidden="true"><GripVertical className="size-4" /></span>
              {onSetMain && index === 0 && (
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-primary px-2 py-1 text-[11px] font-bold text-white"><Star className="size-3 fill-current" aria-hidden="true" /> {t('A4.gallery.main_image', 'Main image')}</span>
              )}
            </div>
            <div className="space-y-2 p-2.5">
              {positionLabel && <p className="text-[11px] font-semibold text-muted-foreground">{positionLabel(index + 1, photos.length)}</p>}
              {pendingLabel && photo.pending && <StatusPill tone="warning">{pendingLabel}</StatusPill>}
              <CategoryField value={photo.category} listId={listId} onSave={(category) => run(() => onUpdate(photo, { category }))} />
              {altLabel && <AltField value={photo.alt} label={altLabel} onSave={(alt) => run(() => onUpdate(photo, { alt }))} />}
              <div className="flex items-center gap-1">
                <button type="button" aria-label={t('A4.common.move_up', 'Move up')} disabled={index === 0} onClick={() => move(index, index - 1)} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy disabled:opacity-30"><ArrowUp className="size-4" aria-hidden="true" /></button>
                <button type="button" aria-label={t('A4.common.move_down', 'Move down')} disabled={index === photos.length - 1} onClick={() => move(index, index + 1)} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy disabled:opacity-30"><ArrowDown className="size-4" aria-hidden="true" /></button>
                <button type="button" aria-label={t('A4.gallery.replace', 'Replace photo')} onClick={() => { replaceTarget.current = photo; replaceInput.current?.click(); }} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy"><RefreshCw className="size-4" aria-hidden="true" /></button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {onSetMain && index !== 0 ? (
                  <button type="button" onClick={() => run(() => onSetMain(photo))} className="text-xs font-bold text-primary">{t('A4.gallery.set_main', 'Make main image')}</button>
                ) : <span />}
                <ConfirmButton label={t('A4.gallery.remove', 'Remove photo')} question={t('A4.gallery.confirm_remove', 'Remove this photo?')} onConfirm={() => run(() => onRemove(photo))} className="flex size-8 items-center justify-center rounded-lg border border-border text-destructive">
                  <Trash2 className="size-4" aria-hidden="true" />
                </ConfirmButton>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AltField({ value, label, onSave }) {
  const [draft, setDraft] = useState(value);
  const [baseline, setBaseline] = useState(value);
  if (value !== baseline) { setBaseline(value); setDraft(value); }
  return (
    <label className="block text-xs font-semibold text-navy">
      {label}
      <Input value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft.trim() !== value) onSave(draft.trim()); }} className="mt-1 h-9 text-sm font-normal" />
    </label>
  );
}
