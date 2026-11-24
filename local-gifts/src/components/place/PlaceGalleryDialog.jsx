'use client';

/**
 * A4 public gallery (screen 13). Opens from the Store Page photo: all of this location's photos, filtered by the categories the business
 * manages, with a full-size view. A real modal: focus moves in, Tab stays in, Esc closes, arrow keys move between photos, and focus goes
 * back to what opened it. Read-only: there is nothing to upload or edit here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { fill } from '@/lib/i18n/a4';

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export function PlaceGalleryDialog({ photos, name, opener, onClose }) {
  const { t } = useLocalization();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const thumbsRef = useRef(new Map());
  const [category, setCategory] = useState(null);
  const [viewing, setViewing] = useState(null); // index in `visible`

  const uncategorized = t('A4.gallery.uncategorized', 'Other');
  const groups = useMemo(() => {
    const map = new Map();
    for (const photo of photos) {
      const key = photo.category || '';
      map.set(key, [...(map.get(key) ?? []), photo]);
    }
    return [...map.entries()].map(([key, list]) => ({ key, label: key || uncategorized, photos: list }));
  }, [photos, uncategorized]);

  const visible = category === null ? photos : (groups.find((g) => g.key === category)?.photos ?? []);
  const altFor = useCallback((photo, index) => photo.alt || `${name} ${index + 1}`, [name]);

  const step = useCallback((delta) => {
    setViewing((current) => (current === null ? current : (current + delta + visible.length) % visible.length));
  }, [visible.length]);

  const closePhoto = useCallback(() => {
    setViewing((current) => {
      // The close button is about to disappear with the photo: hand focus back to the thumbnail it came from.
      queueMicrotask(() => requestAnimationFrame(() => thumbsRef.current.get(current)?.focus()));
      return null;
    });
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, [opener]);

  // On the document, not the dialog: the keys must keep working if focus is ever on nothing (a removed element falls back to <body>).
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (viewing !== null) closePhoto(); else onClose();
        return;
      }
      if (viewing !== null && event.key === 'ArrowRight') step(1);
      if (viewing !== null && event.key === 'ArrowLeft') step(-1);
      if (event.key === 'Tab') {
        const scope = viewing !== null ? dialogRef.current.querySelector('[data-testid=gallery-lightbox]') : dialogRef.current;
        const items = [...scope.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!scope.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [viewing, step, closePhoto, onClose]);

  const pill = (active) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`;
  const current = viewing === null ? null : visible[viewing];

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('A4.gallery.title', 'Photos of our business')} className="fixed inset-0 z-50 overflow-y-auto bg-background" data-testid="gallery-dialog">
      <div className="mx-auto max-w-5xl px-4 pb-10 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{name}</p>
            <h2 className="text-xl font-extrabold text-navy">{t('A4.gallery.title', 'Photos of our business')}</h2>
            <p className="text-sm text-muted-foreground">{t('A4.gallery.subtitle', 'Tapping the main Store Page photo opens this complete categorized gallery.')}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('A4.common.close', 'Close')} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {groups.length > 1 || groups[0]?.key ? (
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label={t('A4.gallery.category', 'Category')}>
            <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={pill(category === null)}>{t('A4.gallery.all', 'All photos')} ({photos.length})</button>
            {groups.map((g) => (
              <button key={g.key} type="button" aria-pressed={category === g.key} onClick={() => setCategory(g.key)} className={pill(category === g.key)}>{g.label} ({g.photos.length})</button>
            ))}
          </div>
        ) : null}

        {photos.length === 0 ? (
          <p className="mt-8 text-center text-sm font-medium text-muted-foreground">{t('A4.gallery.empty', 'No photos added yet')}</p>
        ) : (
          <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((photo, index) => (
              <li key={photo.url}>
                <button ref={(el) => { if (el) thumbsRef.current.set(index, el); else thumbsRef.current.delete(index); }} type="button" onClick={() => setViewing(index)} aria-label={fill(t('A4.gallery.open_photo', 'Open photo {number}'), { number: index + 1 })} className="relative block aspect-square w-full overflow-hidden rounded-xl bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="gallery-thumb">
                  <Image src={photo.url} alt={altFor(photo, index)} fill sizes="(min-width: 1024px) 240px, 50vw" className="object-cover" unoptimized />
                </button>
              </li>
            ))}
          </ul>
        )}

        <button type="button" onClick={onClose} className="mt-5 flex w-full items-center justify-center gap-1 rounded-xl border border-border py-3 text-sm font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <ChevronLeft className="size-4" aria-hidden="true" /> {t('A4.gallery.back', 'Back to Store Page')}
        </button>
      </div>

      {current && (
        <div className="fixed inset-0 z-10 flex flex-col bg-black/95" data-testid="gallery-lightbox">
          <div className="flex items-center justify-between p-3 text-white">
            <p className="text-sm font-semibold" aria-live="polite">{fill(t('A4.gallery.dialog', 'Photo {number} of {total}'), { number: viewing + 1, total: visible.length })}</p>
            <button type="button" autoFocus onClick={closePhoto} aria-label={t('A4.common.close', 'Close')} className="flex size-10 items-center justify-center rounded-full bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><X className="size-5" aria-hidden="true" /></button>
          </div>
          <div className="relative min-h-0 flex-1">
            <Image src={current.url} alt={altFor(current, viewing)} fill sizes="100vw" className="object-contain" unoptimized />
            {visible.length > 1 && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t('A4.gallery.previous', 'Previous photo')} className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ChevronLeft className="size-6" aria-hidden="true" /></button>
                <button type="button" onClick={() => step(1)} aria-label={t('A4.gallery.next', 'Next photo')} className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ChevronRight className="size-6" aria-hidden="true" /></button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
