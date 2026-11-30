'use client';

/**
 * W02 Business Gift journey: the recorded timeline and the refund panel of Sale Detail. The events and the refund summary come ready from the server
 * (BACKEND/services/lg.saleJourney.js), so this only labels them: it cannot add an event or a state the records do not hold.
 */
import { CalendarDays, Check, Clock, ClipboardList, CreditCard, Info, Mail, RotateCcw, ShoppingBag, X } from 'lucide-react';
import { money, saleDateTime } from '@/lib/constants/sales';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const fill = (text, vars) => Object.entries(vars).reduce((out, [key, value]) => out.replace(`{${key}}`, value ?? ''), text);

const DOT = {
  done: { icon: Check, dot: 'bg-success text-white', label: 'text-navy' },
  sent: { icon: Mail, dot: 'bg-muted text-navy', label: 'text-navy' },
  pending: { icon: Clock, dot: 'bg-warning/25 text-warning', label: 'text-navy' },
  bad: { icon: X, dot: 'bg-destructive/10 text-destructive', label: 'text-destructive' },
  refunded: { icon: RotateCcw, dot: 'bg-destructive text-white', label: 'text-destructive' },
  muted: { icon: Clock, dot: 'bg-muted text-muted-foreground', label: 'text-navy' },
};

// Refund & Resend spec (26 Nov 2026) visual: a finished resend or refund is a green dot, a pending one grey, a failure red.
const EVENT_STYLE = {
  purchased: { ...DOT.done, icon: ShoppingBag },
  resend_started: { ...DOT.muted, icon: Mail },
  resent: { ...DOT.done, icon: Mail },
  resend_failed: DOT.bad,
  delivery_sent: DOT.sent,
  delivery_failed: DOT.bad,
  expired: DOT.muted,
  cancelled: DOT.muted,
  refund_pending: DOT.muted,
  refund_failed: DOT.bad,
  refund_cancelled: DOT.muted,
  partially_refunded: DOT.refunded,
  refunded: { ...DOT.done, icon: RotateCcw },
};

export function SaleTimeline({ events }) {
  const { t, locale } = useBusinessLocalization();
  if (!events?.length) return null;

  return (
    <section aria-labelledby="sale-timeline-title" className="rounded-xl border border-border bg-card p-4" data-testid="sale-timeline">
      <h2 id="sale-timeline-title" className="text-base font-bold text-navy">{t('sales.journey.title', 'Gift timeline')}</h2>
      <ol className="mt-3">
        {events.map((event, index) => {
          const style = EVENT_STYLE[event.type] ?? DOT.done;
          const Icon = style.icon;
          const last = index === events.length - 1;
          const amount = event.amount_cents != null ? money(event.amount_cents, locale) : null;
          const isRedemption = event.type === 'partially_redeemed' || event.type === 'redeemed';
          // The spec's journey: the outcome carries "Retour: € 50,00 | Gift service: € 1,99"; a start or failure only its moment.
          const isRefundOutcome = event.type === 'refunded' || event.type === 'partially_refunded';
          const isRefundStep = event.type === 'refund_pending' || event.type === 'refund_failed' || event.type === 'refund_cancelled';
          return (
            <li key={event.key} data-event={event.type} className={`relative flex gap-3 ${last ? '' : 'pb-4'}`}>
              {!last && <span aria-hidden="true" className="absolute left-4 top-8 h-[calc(100%-2rem)] w-px -translate-x-1/2 bg-border" />}
              <span className={`z-10 flex size-8 shrink-0 items-center justify-center rounded-full ${style.dot}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className={`text-sm font-semibold leading-tight ${style.label}`}>{t(`sales.event.${event.type}`, event.type)}</p>
                <p className="text-xs text-muted-foreground">{saleDateTime(event.at, locale) ?? t('sales.journey.noTime', 'Time not recorded')}</p>
                {isRedemption && amount && (
                  <p className="mt-0.5 text-sm text-navy">{fill(t('sales.journey.redeemedAmount', '{amount} redeemed · {balance} remaining'), { amount, balance: money(event.balance_after_cents, locale) })}</p>
                )}
                {isRefundOutcome && amount && (
                  <p className="mt-0.5 text-xs text-muted-foreground" data-testid="journey-refund-detail">
                    {[fill(t('sales.journey.refundAmount', 'Refunded: {amount}'), { amount }),
                      event.retained_service_fee_cents > 0 ? fill(t('sales.journey.retainedService', 'Retained Gift service fee: {amount}'), { amount: money(event.retained_service_fee_cents, locale) }) : null,
                      event.retained_video_fee_cents > 0 ? fill(t('sales.journey.retainedVideo', 'Retained Gift service fee – video: {amount}'), { amount: money(event.retained_video_fee_cents, locale) }) : null,
                    ].filter(Boolean).join(' | ')}
                    {/* Client answer 7 (30 Nov 2026): a kept fee is LocalGifts' money, never the business's revenue. */}
                    {(event.retained_service_fee_cents > 0 || event.retained_video_fee_cents > 0) && (
                      <span className="block" data-testid="journey-retained-note">{t('sales.journey.retainedNote', 'Retained by LocalGifts, not part of your revenue.')}</span>
                    )}
                  </p>
                )}
                {!isRedemption && !isRefundOutcome && !isRefundStep && amount && <p className="mt-0.5 text-sm text-navy">{amount}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-navy" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-xs font-semibold text-navy">{label}</dt>
        <dd className="break-words text-sm text-navy">{children}</dd>
      </div>
    </div>
  );
}

const PANEL = {
  completed: { box: 'border-destructive/20 bg-destructive/5', title: 'text-destructive', icon: Info },
  partial: { box: 'border-destructive/20 bg-destructive/5', title: 'text-destructive', icon: Info },
  pending: { box: 'border-warning/40 bg-warning/10', title: 'text-navy', icon: Clock },
  failed: { box: 'border-destructive/20 bg-destructive/5', title: 'text-destructive', icon: X },
};

export function SaleRefundPanel({ refund }) {
  const { t, locale } = useBusinessLocalization();
  if (!refund) return null;

  const style = PANEL[refund.state];
  const Icon = style.icon;
  const open = refund.state === 'pending' || refund.state === 'failed';
  const amount = money(refund.amount_cents, locale);
  const date = saleDateTime(refund.at, locale);
  const titles = { completed: 'Gift refunded', partial: 'Partly refunded', pending: 'Refund pending', failed: 'Refund failed' };
  const bodyKey = refund.state === 'completed' && !refund.provider_confirmed ? 'recordedBody' : `${refund.state}Body`;
  const bodies = {
    completedBody: 'The full amount of {amount} was returned to the buyer via the payment provider on {date}.',
    recordedBody: 'This Gift was recorded as refunded on {date}. For this older refund, no provider confirmation was stored.',
    partialBody: '{amount} was returned to the buyer via the payment provider.',
    pendingBody: 'The payment provider is processing the refund of {amount}. This Gift cannot be used in the meantime.',
    failedBody: 'The refund of {amount} did not go through. LocalGifts is looking into it. This Gift cannot be used in the meantime.',
  };

  return (
    <section className={`rounded-xl border p-4 ${style.box}`} data-testid="sale-refund-panel" data-state={refund.state}>
      <div className="flex gap-3">
        <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-current ${style.title}`}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className={`text-base font-bold ${style.title}`}>{t(`sales.refundPanel.${refund.state}`, titles[refund.state])}</h2>
          <p className="mt-0.5 text-sm text-navy">{fill(t(`sales.refundPanel.${bodyKey}`, bodies[bodyKey]), { amount, date })}</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-3 border-t border-current/10 pt-3 min-[360px]:grid-cols-2">
        <Fact icon={CreditCard} label={open ? t('sales.refundPanel.requestedAmount', 'Amount') : t('sales.refundPanel.amount', 'Refunded amount')}>{amount}</Fact>
        {date && <Fact icon={CalendarDays} label={open ? t('sales.refundPanel.requestedAt', 'Requested on') : t('sales.refundPanel.date', 'Refund date')}>{date}</Fact>}
        {/* The spec's confirmation asks no reason, so a refund without one simply shows none. */}
        {refund.reason && <Fact icon={ClipboardList} label={t('sales.refundPanel.reason', 'Reason')}>{refund.reason}</Fact>}
      </dl>
    </section>
  );
}
