'use client';

/**
 * UXUI pack §9/§11 — the real itemized breakdown (Gift price + service fee
 * + optional video fee + total). Factored out of PaymentScreen.jsx (where it
 * first shipped) so Personalise's own order summary can show the identical
 * breakdown instead of a bare "Total" line — direct user report: Personalise
 * showed the correct total but none of what made it up, while Payment (one
 * step later, same purchase) already showed the full itemization. One
 * component, used by both, so they can't drift apart again.
 *
 * Every figure comes straight from the intent's own server-computed fields
 * (never recomputed client-side) — `gift_amount_cents`/`service_fee_cents`/
 * `video_fee_cents` are serialized by lg.checkout.controller.js:serializeIntent
 * specifically for this.
 */
import { Info } from 'lucide-react';
import { formatEuroFull } from '@/lib/formatCustomer';

export function CheckoutPriceBreakdown({ intent, t, paymentFeeCents, totalCents }) {
  // PC-01: the extra payment costs for the chosen method (LocalGifts pays the first EUR 0.50); undefined = what the server last stored.
  const feeCents = paymentFeeCents ?? intent?.payment_fee_cents ?? 0;
  const total = totalCents ?? intent?.amount_cents;
  const hasVideoFee = (intent?.video_fee_cents ?? 0) > 0;
  const hasCardFee = (intent?.service_fee_cents ?? 0) > 0; // `service_fee_cents` = the fixed fee of the order = the Gift Service (23 Nov 2026)
  // Mock layout (#52 pages 27/28): plain label/amount rows, a divider, then a bold total.
  return (
    <div className="space-y-3 text-[15px] text-foreground">
      <div className="flex items-center justify-between">
        <span>{t('checkout.payment.gift_price', 'Gift price')}</span>
        <span>{formatEuroFull(intent?.gift_amount_cents)}</span>
      </div>
      {hasCardFee && (
        <div className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            {/* 23 Nov 2026 brief: "Gift Service" EUR 1.99 on every purchase, with its fixed explanation. */}
            <span data-testid="card-fee-label" className="block">{t('pf.service', 'Gift service')}</span>
            <span data-testid="card-fee-hint" className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
              {t('pf.service_hint', 'Incl. unique QR code, digital Gift management & Gift Reveal.')}
            </span>
          </span>
          <span className="shrink-0">{formatEuroFull(intent?.service_fee_cents)}</span>
        </div>
      )}
      {hasVideoFee && (
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span data-testid="video-fee-label">{t('pf.video_fee', 'Gift service – video')}</span>
            <Info className="size-3.5 text-muted-foreground/70" aria-hidden="true" />
          </span>
          <span>{formatEuroFull(intent?.video_fee_cents)}</span>
        </div>
      )}
      {feeCents > 0 && (
        <div className="flex items-start justify-between gap-4" data-testid="payment-fee-line">
          <span className="min-w-0">
            <span className="block">{t('checkout.fee.payment', 'Extra payment costs')}</span>
            <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
              {t('checkout.fee.payment_hint', 'For this payment method. LocalGifts pays the first €0.50.')}
            </span>
          </span>
          <span className="shrink-0">{formatEuroFull(feeCents)}</span>
        </div>
      )}
      <div className="flex items-end justify-between border-t border-border pt-4">
        <div>
          <p className="text-xl font-extrabold text-navy">{t('checkout.payment.total', 'Total')}</p>
          <p className="text-[11px] text-muted-foreground">{t('checkout.payment.taxes_included', 'All taxes included')}</p>
        </div>
        <span className="text-[28px] font-extrabold leading-none text-navy" data-testid="checkout-total">{formatEuroFull(total)}</span>
      </div>
    </div>
  );
}
