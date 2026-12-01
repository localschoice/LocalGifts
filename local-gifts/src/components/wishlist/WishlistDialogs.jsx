'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026): the app-wide Wishlist dialogs, mounted once in the customer layout.
 *   - "Je Wishlist is vol" (page 4): the incoming Gift + the nine wishes, pick exactly one, "[naam] vervangen" stays disabled until then.
 *     One close action (×). The server replaces atomically and keeps the replaced wish's Like; cancel / failure change nothing.
 *   - "Ook uit je Wishlist verwijderen?" (page 4): unliking a Gift that is the source of a wish. "Uit beide verwijderen" removes the
 *     linked wish and the Like; Annuleren changes nothing.
 */
import { useState } from 'react';
import { X } from 'lucide-react';
import { Sheet, SheetContent, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWishlistUiStore } from '@/stores/wishlistUiStore';
import { useReplaceWish, useUnlikeWithWishes } from '@/hooks/useWishlist';
import { WishTile, wishTitle } from './WishTile';

/** A small confirmation (bottom sheet on phones, centred on desktop). */
export function ConfirmSheet({ open, onOpenChange, title, text, confirmLabel, cancelLabel, onConfirm, busy = false, testId }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open && (
        <SheetContent role="alertdialog" data-testid={testId}>
          <SheetBody className="space-y-2 px-5 pb-2 pt-4">
            <SheetTitle className="text-lg font-bold text-foreground">{title}</SheetTitle>
            {text && <p className="text-sm text-muted-foreground">{text}</p>}
          </SheetBody>
          <SheetFooter className="flex flex-col-reverse gap-2 shadow-none sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-11 rounded-full sm:min-w-32" onClick={() => onOpenChange(false)} disabled={busy} data-testid={testId ? `${testId}-cancel` : undefined}>{cancelLabel}</Button>
            <Button className="h-11 rounded-full font-bold sm:min-w-32" onClick={onConfirm} disabled={busy} data-testid={testId ? `${testId}-confirm` : undefined}>{confirmLabel}</Button>
          </SheetFooter>
        </SheetContent>
      )}
    </Sheet>
  );
}

function FullSheet() {
  const full = useWishlistUiStore((s) => s.full);
  const close = useWishlistUiStore((s) => s.closeFull);
  return (
    <Sheet open={!!full} onOpenChange={(open) => { if (!open) close(); }}>
      {full && <FullSheetInner key={full.incoming.gift_id} full={full} close={close} />}
    </Sheet>
  );
}

function FullSheetInner({ full, close }) {
  const { t, locale } = useLocalization();
  const replace = useReplaceWish();
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const chosen = full.items.find((i) => i.id === selected) ?? null;
  const incomingTitle = full.incoming.title ?? '';

  async function confirm() {
    if (!chosen) return;
    setBusy(true);
    const ok = await replace(full.incoming.gift_id, chosen.id);
    setBusy(false);
    if (ok) close();
  }

  return (
    <SheetContent data-testid="wishlist-full">
      <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-3">
        <div className="min-w-0">
          <SheetTitle className="text-lg font-bold text-foreground">{t('wl.full.title', 'Your Wishlist is full')}</SheetTitle>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('wl.full.text', 'You can save up to 9 Gifts. Which Gift would you like to replace?')}</p>
        </div>
        <button type="button" onClick={close} aria-label={t('wl.close', 'Close')} className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" data-testid="wishlist-full-close">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <SheetBody className="space-y-3 px-5 pb-3">
        <div className="flex items-center gap-3 rounded-xl bg-accent p-2" data-testid="wishlist-full-incoming">
          <div className="w-20 shrink-0"><WishTile item={full.incoming} variant="static" showUnavailable={false} imageSizes="80px" /></div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">{t('wl.full.new_item', 'New item')}</p>
            <p className="truncate text-sm font-bold text-foreground">{incomingTitle}</p>
          </div>
        </div>
        <div role="radiogroup" aria-label={t('wl.full.text', 'You can save up to 9 Gifts. Which Gift would you like to replace?')} className="grid grid-cols-3 gap-2">
          {full.items.map((item) => (
            <WishTile key={item.id} item={item} variant="select" selected={selected === item.id} onSelect={() => setSelected(item.id)} />
          ))}
        </div>
      </SheetBody>
      <SheetFooter>
        <Button className="h-12 w-full rounded-full text-base font-bold" disabled={!chosen || busy} onClick={confirm} data-testid="wishlist-full-replace">
          {chosen ? t('wl.full.replace', 'Replace {name}').replace('{name}', wishTitle(chosen, locale)) : t('wl.full.replace_generic', 'Replace')}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}

function UnlikeConfirm() {
  const { t } = useLocalization();
  const target = useWishlistUiStore((s) => s.unlike);
  const close = useWishlistUiStore((s) => s.closeUnlike);
  const unlikeBoth = useUnlikeWithWishes();
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmSheet
      open={!!target}
      onOpenChange={(open) => { if (!open && !busy) close(); }}
      title={t('wl.unlike.title', 'Remove from your Wishlist too?')}
      text={t('wl.unlike.text', 'This Gift is also on your Wishlist. Remove it from both lists?')}
      confirmLabel={t('wl.unlike.both', 'Remove from both')}
      cancelLabel={t('wl.cancel', 'Cancel')}
      busy={busy}
      testId="wishlist-unlike"
      onConfirm={async () => {
        setBusy(true);
        const ok = await unlikeBoth(target?.giftId);
        setBusy(false);
        if (ok) close();
      }}
    />
  );
}

export function WishlistDialogs() {
  return (
    <>
      <FullSheet />
      <UnlikeConfirm />
    </>
  );
}
