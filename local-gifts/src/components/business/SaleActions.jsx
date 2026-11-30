'use client';

/**
 * Refund & Resend | Business (client spec 26 Nov 2026): the two Sale Detail buttons, in their existing place and size. Each is active or
 * visibly disabled (grey, not clickable) with the reason beneath; one shared reason is shown once. Both open a confirmation with Cancel.
 * Everything here comes from `sale.actions`, which the server computes (BACKEND/services/lg.saleActions.service.js) and evaluates again
 * when the action is confirmed, so a stale page can never act on its own.
 * Client answers 30 Nov 2026: the refund returns the whole order except a fee for a service that was delivered (answer 8); a kept fee is
 * shown as "Behouden Gift-servicekosten" and is LocalGifts' money, not the business's (answer 7). Payment costs are always returned.
 */
import { useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useRefundSale, useResendSale } from '@/hooks/useSales';
import { money } from '@/lib/constants/sales';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const newKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const DISABLED = 'disabled:pointer-events-none disabled:border-transparent disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100';

function ConfirmDialog({ open, onOpenChange, title, testId, children, confirmLabel, onConfirm, busy }) {
  const { t } = useBusinessLocalization();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Popup
          data-testid={testId}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-background p-5 shadow-xl focus-visible:outline-none"
        >
          <DialogPrimitive.Title className="text-lg font-bold text-navy">{title}</DialogPrimitive.Title>
          <div className="mt-2 text-sm text-navy">{children}</div>
          <div className="mt-5 flex flex-col gap-2">
            <Button className="h-auto min-h-10 w-full whitespace-normal py-2" loading={busy} onClick={onConfirm} data-testid={`${testId}-confirm`}>
              {confirmLabel}
            </Button>
            <DialogPrimitive.Close
              render={<Button variant="ghost" className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={busy} data-testid={`${testId}-cancel`} />}
            >
              {t('sales.dialog.cancel', 'Cancel')}
            </DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function AmountRow({ label, children, strong = false, testId }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 ${strong ? 'mt-1 border-t border-border pt-2 text-base font-bold' : ''}`} data-testid={testId}>
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0 tabular-nums">{children}</dd>
    </div>
  );
}

export function SaleActions({ sale, locationId }) {
  const { t, locale } = useBusinessLocalization();
  const actions = sale.actions ?? {};
  const resend = useResendSale(locationId);
  const refund = useRefundSale(locationId);
  const [dialog, setDialog] = useState(null); // 'resend' | 'refund'
  const [key, setKey] = useState(null);
  const quote = actions.refund_quote;
  const reason = (code) => t(`sales.reason.${code}`, t('sales.reason.other', 'This action is not available for this Gift.'));

  function open(which) {
    setKey(newKey());
    setDialog(which);
  }

  async function confirmResend() {
    try {
      await resend.mutateAsync({ instanceId: sale.id, idempotencyKey: key });
      toast.success(t('sales.resend.done', 'Gift successfully resent.'));
    } catch (err) {
      const code = err?.response?.data?.reason;
      toast.error(code ? reason(code) : t('sales.resend.failed', 'Unable to resend the Gift.'));
    }
    setDialog(null);
  }

  async function confirmRefund() {
    try {
      const out = await refund.mutateAsync({ instanceId: sale.id, expectedRefundCents: quote?.refund_cents, idempotencyKey: key });
      if (out.refund_lock) toast.message(t('sales.refundDialog.pending', 'Refund in progress.'));
      else toast.success(t('sales.refundDialog.done', 'Refund successful.'));
    } catch (err) {
      const code = err?.response?.data?.error;
      const known = err?.response?.data?.reason ?? (code === 'amount_changed' ? 'amount_changed' : null);
      toast.error(known ? reason(known) : t('sales.refundDialog.failed', 'Refund failed.'));
    }
    setDialog(null);
  }

  const reasons = [...new Set([actions.resend_unavailable, actions.refund_unavailable].filter(Boolean))];

  return (
    <>
      <div className="flex flex-col gap-2 min-[400px]:flex-row" data-testid="sale-actions">
        <Button
          className={`h-auto min-h-10 min-w-0 flex-1 whitespace-normal py-2 ${DISABLED}`}
          disabled={!actions.can_resend}
          aria-describedby={actions.resend_unavailable ? `sale-reason-${actions.resend_unavailable}` : undefined}
          onClick={() => open('resend')}
          data-testid="sale-resend"
        >
          {t('sales.detail.resendGift', 'Resend Gift')}
        </Button>
        <Button
          variant="outline"
          className={`h-auto min-h-10 min-w-0 flex-1 whitespace-normal border-destructive py-2 text-destructive hover:bg-destructive/10 ${DISABLED}`}
          disabled={!actions.can_refund}
          aria-describedby={actions.refund_unavailable ? `sale-reason-${actions.refund_unavailable}` : undefined}
          onClick={() => open('refund')}
          data-testid="sale-refund"
        >
          {t('sales.detail.refundGift', 'Refund Gift')}
        </Button>
      </div>
      {reasons.length > 0 && (
        <div className="-mt-1 flex flex-col gap-0.5" data-testid="sale-action-reasons">
          {reasons.map((code) => (
            <p key={code} id={`sale-reason-${code}`} className="text-xs text-muted-foreground" data-reason={code}>{reason(code)}</p>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={dialog === 'resend'}
        onOpenChange={(next) => !next && setDialog(null)}
        title={t('sales.resend.title', 'Resend this Gift?')}
        testId="resend-dialog"
        confirmLabel={t('sales.resend.confirm', 'Resend')}
        onConfirm={confirmResend}
        busy={resend.isPending}
      >
        <p>{t('sales.resend.body', 'The Gift will be resent to the original recipient.')}</p>
        {(sale.recipient_name || sale.recipient_email) && (
          <p className="mt-2 break-words font-semibold">{[sale.recipient_name, sale.recipient_email].filter(Boolean).join(' · ')}</p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'refund' && !!quote}
        onOpenChange={(next) => !next && setDialog(null)}
        title={t('sales.refundDialog.title', 'Refund this Gift?')}
        testId="refund-dialog"
        confirmLabel={t('sales.refundDialog.confirm', 'Confirm refund')}
        onConfirm={confirmRefund}
        busy={refund.isPending}
      >
        {quote && (
          <>
            <p>{t('sales.refundDialog.consequence', 'The Gift can no longer be used after the refund.')}</p>
            <dl className="mt-3">
              <AmountRow label={t('sales.refundDialog.paid', 'Originally paid')} testId="refund-paid">{money(quote.paid_cents, locale)}</AmountRow>
              {quote.gift_service_fee_cents > 0 && (
                <AmountRow label={t('sales.refundDialog.retained', 'Retained Gift service fee')} testId="refund-retained">{money(quote.retained_gift_service_fee_cents, locale)}</AmountRow>
              )}
              {quote.video_fee_cents > 0 && (
                <AmountRow label={t('sales.refundDialog.video', 'Retained Gift service fee – video')} testId="refund-video">{money(quote.retained_video_fee_cents ?? 0, locale)}</AmountRow>
              )}
              <AmountRow strong label={t('sales.refundDialog.amount', 'Refund amount')} testId="refund-amount">{money(quote.refund_cents, locale)}</AmountRow>
            </dl>
            {(quote.retained_gift_service_fee_cents > 0 || quote.retained_video_fee_cents > 0) && (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="refund-retained-note">
                {t('sales.refundDialog.retainedNote', 'Retained fees belong to LocalGifts, not to your business. Your business is only charged the Gift value.')}
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">{t('sales.refundDialog.method', 'The amount will be refunded via the original payment method.')}</p>
          </>
        )}
      </ConfirmDialog>
    </>
  );
}
