'use client';

/**
 * Kids phase 2, P16: link a Gift from the adult's OWN My Gifts (received + bought, active) to a child profile. The server only accepts an
 * instance this adult may already see in GET /api/lg/me/gifts; the Gift itself (ownership, codes, money) never changes.
 */
import { Check, Loader2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useMyGiftsQuery } from '@/hooks/useMyGifts';
import { formatEuro } from '@/lib/formatCustomer';
import { assignErrorMessage, fill } from './useFamily';

function itemTitle(item, locale, t) {
  if (item.type === 'offer' || item.gift?.title_nl || item.gift?.title_en) {
    const nl = item.gift?.title_nl || item.title_nl; const en = item.gift?.title_en || item.title_en;
    return (locale === 'nl' ? nl || en : en || nl) || '';
  }
  return t('mygifts.value_title', '{amount} Gift Credit').replace('{amount}', formatEuro(item.value_cents));
}

export function AssignGiftSheet({ open, onOpenChange, child, assignedIds, assign }) {
  const { t, locale } = useLocalization();
  const received = useMyGiftsQuery('received', 'active');
  const bought = useMyGiftsQuery('bought', 'active');
  const seen = new Set();
  const items = [...(received.data?.items ?? []), ...(bought.data?.items ?? [])].filter((i) => (seen.has(i.id) ? false : seen.add(i.id)));
  const loading = received.isLoading || bought.isLoading;
  const nickname = child?.nickname ?? '';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent data-testid="assign-gift">
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold text-navy">{fill(t('kf.assign.title', 'Link a Gift to {nickname}'), { nickname })}</SheetTitle>
          <button type="button" onClick={() => onOpenChange(false)} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-3 px-5 pb-6">
          <p className="text-sm text-muted-foreground">{fill(t('kf.assign.body', 'Only Gifts in your own My Gifts. The Gift stays yours: {nickname} sees it in the kids world, without codes.'), { nickname })}</p>
          {assign.isError && <p role="alert" className="text-sm font-medium text-destructive">{assignErrorMessage(assign.error, t)}</p>}
          {loading ? (
            <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground" data-testid="assign-gift-empty">{t('kf.assign.empty', 'You have no Gifts to link right now.')}</p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="assign-gift-list">
              {items.map((item) => {
                const linked = assignedIds.has(item.id);
                const pending = assign.isPending && assign.variables === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={linked || assign.isPending}
                      onClick={() => assign.mutate(item.id)}
                      data-testid={`assign-gift-${item.id}`}
                      className="flex w-full items-center gap-3 rounded-xl border border-border p-3 text-left transition-colors hover:bg-muted/40 disabled:cursor-default disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-navy">{itemTitle(item, locale, t)}</span>
                        {item.location?.name && <span className="block truncate text-xs text-muted-foreground">{item.location.name}</span>}
                      </span>
                      {linked ? (
                        <span className="flex items-center gap-1 text-xs font-semibold text-success"><Check className="size-4" aria-hidden="true" />{t('kf.assign.linked', 'Linked')}</span>
                      ) : pending ? (
                        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <span className="text-sm font-semibold text-primary">{t('kids.family.assign', 'Assign to child profile')}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
