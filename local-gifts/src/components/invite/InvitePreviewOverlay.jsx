'use client';

/**
 * Invite V1 "Preview": the organiser checks the complete guest experience (envelope, card, turn, the optional RSVP / calendar / route /
 * Wishlist blocks) before sharing, can jump back to either card side in the editor, then shares (new) or saves (edit).
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { viewOf } from '@/lib/invite/model';
import { InviteExperience } from './InviteExperience';

export function InvitePreviewOverlay({ draft, t, locale, onClose, onEditSide, onConfirm, confirmLabel, busy, error }) {
  const [replay, setReplay] = useState(0);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => { html.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, []);
  const view = viewOf(draft);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground" role="dialog" aria-modal="true" aria-labelledby="invite-preview-title" data-testid="invite-preview">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5">
        <button ref={closeRef} type="button" onClick={onClose} aria-label={t('inv.preview.close', 'Close preview')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted" data-testid="invite-preview-close"><X className="size-5" aria-hidden="true" /></button>
        <h2 id="invite-preview-title" className="flex-1 text-center text-base font-bold">{t('inv.preview.title', 'Invitation preview')}</h2>
        <button type="button" onClick={() => setReplay((n) => n + 1)} aria-label={t('inv.preview.replay', 'Play again')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted" data-testid="invite-preview-replay"><RotateCcw className="size-5" aria-hidden="true" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-md px-5 pb-6 pt-8">
          <InviteExperience key={replay} view={view} locale={locale} t={t} preview />
        </div>
      </div>
      <div className="shrink-0 border-t border-border bg-background px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto w-full max-w-md">
          {error && <p className="mb-2 text-sm font-semibold text-destructive" role="alert" data-testid="invite-save-error">{error}</p>}
          <div className="mb-2 grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-10 rounded-xl text-sm" onClick={() => onEditSide('front')} data-testid="invite-preview-edit-front">1/2 {t('inv.preview.front', 'Front')}</Button>
            <Button variant="outline" className="h-10 rounded-xl text-sm" onClick={() => onEditSide('details')} data-testid="invite-preview-edit-back">2/2 {t('inv.preview.back', 'Invitation')}</Button>
          </div>
          <Button className="h-12 w-full rounded-xl text-base font-semibold" disabled={busy} onClick={onConfirm} data-testid="invite-preview-confirm">
            {busy ? t('inv.save.saving', 'Saving…') : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
