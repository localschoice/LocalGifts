'use client';

/** Kids phase 2, P16: removing a child profile, with a clear list of what is removed and that Gifts stay with the adult. */
import { Loader2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { familyErrorMessage, fill } from './useFamily';

export function DeleteChildSheet({ open, onOpenChange, child, remove, onDeleted }) {
  const { t } = useLocalization();
  const nickname = child?.nickname ?? '';
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!remove.isPending) onOpenChange(o); }}>
      <SheetContent data-testid="delete-child">
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold text-navy">{fill(t('kf.delete.title', 'Remove {nickname}?'), { nickname })}</SheetTitle>
          <button type="button" onClick={() => onOpenChange(false)} disabled={remove.isPending} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-4 px-5 pb-6">
          <p className="text-sm text-foreground">{t('kids.family.delete_body', 'Personal information and shared links will be removed or disconnected. Valid gifts stay under your control.')}</p>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-navy">{t('kf.delete.list_title', 'What happens:')}</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground" data-testid="delete-child-list">
              <li>{t('kf.delete.item_profile', 'The profile, wishes, favourite places and creations are deleted.')}</li>
              <li>{t('kf.delete.item_sessions', 'Any open kids world session on a device is ended.')}</li>
              <li>{t('kf.delete.item_gifts', 'Linked Gifts are unlinked and stay in your own My Gifts.')}</li>
            </ul>
          </div>
          {remove.isError && <p role="alert" className="text-sm font-medium text-destructive">{familyErrorMessage(remove.error, t)}</p>}
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: onDeleted })}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-destructive px-5 text-[15px] font-bold text-white disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2"
            data-testid="delete-child-confirm"
          >
            {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t('kids.family.delete_confirm', 'Remove this profile')}
          </button>
          <button type="button" onClick={() => onOpenChange(false)} disabled={remove.isPending} className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('kids.common.cancel', 'Cancel')}
          </button>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
