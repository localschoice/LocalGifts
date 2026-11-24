'use client';

/**
 * A4 Order Management (18 Nov 2026) on top of Home Delivery. One order flow, shown in the existing business app:
 *   <OrderSummaryCard />    compact urgent card (Sales inbox / Business Home): reference, Gift, time left, "Bekijk bestelling"
 *   <OrderDetail />         the order: timeline of committed events, address, window, phone and ONLY the next valid action
 *   <DeliveryInbox />       open orders at the top of Sales
 *   <SaleDeliverySection /> a sold Gift's order attempts on the sale detail
 * The server owns every rule (15-minute deadline, allowed transitions, stale taps); the countdown here is display only. Delivery never
 * redeems the Gift: the QR / code is still redeemed with Scan.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, MapPin, Phone, Truck, Loader2, CheckCircle2, XCircle, TimerOff, AlertTriangle, ChevronRight, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { deliveryApi } from '@/services/api';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { cn } from '@/lib/utils';

const TZ = 'Europe/Amsterdam';
const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), s);
const FLOW = ['requested', 'confirmed', 'preparing', 'on_the_way', 'delivered'];
const EXCEPTIONS = ['declined', 'expired', 'cancelled', 'delivery_issue'];

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(id); }, [intervalMs]);
  return now;
}

export function formatMoment(date, start, end, locale) {
  if (!date) return '';
  const d = new Date(`${date}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${d}, ${start}–${end}`;
}
const stamp = (iso, locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const hhmm = (iso, locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Live status: a waiting order past its deadline shows as expired at once (the server records it on the next read). */
export function liveStatus(request, now) {
  return request.status === 'requested' && new Date(request.expires_at).getTime() <= now ? 'expired' : request.status;
}

function countdown(expiresAt, now) {
  const ms = Math.max(0, new Date(expiresAt).getTime() - now);
  return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
}

const TONE = {
  requested: 'border-warning/40 bg-warning/5', confirmed: 'border-success/40 bg-success/5', preparing: 'border-success/40 bg-success/5', on_the_way: 'border-success/40 bg-success/5',
  delivered: 'border-border bg-card', completed: 'border-border bg-card', declined: 'border-border bg-card', expired: 'border-border bg-card', cancelled: 'border-border bg-card', delivery_issue: 'border-destructive/40 bg-destructive/5',
};

export function OrderStatusLabel({ status }) {
  const { t } = useBusinessLocalization();
  const icon = status === 'requested' ? Clock : status === 'delivery_issue' ? AlertTriangle : status === 'expired' ? TimerOff : ['declined', 'cancelled'].includes(status) ? XCircle : CheckCircle2;
  const Icon = icon;
  const tone = status === 'requested' ? 'text-warning' : status === 'delivery_issue' ? 'text-destructive' : ['declined', 'cancelled', 'expired'].includes(status) ? 'text-muted-foreground' : 'text-success';
  return <span className={cn('inline-flex items-center gap-1.5 text-sm font-bold', tone)} data-testid="order-status"><Icon className="size-4" aria-hidden="true" />{t(`orders.status.${status}`, status)}</span>;
}

/** Compact urgent card (Sales inbox, Business Home). */
export function OrderSummaryCard({ request }) {
  const { t, locale } = useBusinessLocalization();
  const now = useNow();
  const status = liveStatus(request, now);
  const title = locale === 'en' ? request.gift?.title_en || request.gift?.title_nl : request.gift?.title_nl || request.gift?.title_en;
  return (
    <Link href={`/business/orders/${request.id}`} className={cn('block space-y-1.5 rounded-2xl border p-4 transition-colors hover:bg-muted/40', TONE[status])} data-testid="order-card" data-status={status}>
      <div className="flex items-start justify-between gap-3">
        <OrderStatusLabel status={status} />
        {status === 'requested' && <span className="text-xs font-bold tabular-nums text-warning" data-testid="order-countdown">{fill(t('orders.timeLeft', 'Nog {time}'), { time: countdown(request.expires_at, now) })}</span>}
      </div>
      <p className="text-sm font-semibold text-navy">{request.reference ? `${request.reference} · ` : ''}{title}</p>
      <p className="text-xs text-muted-foreground">{formatMoment(request.agreed_date ?? request.preferred_date, request.agreed_window_start ?? request.window_start, request.agreed_window_end ?? request.window_end, locale)}</p>
      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-primary">{t('orders.view', 'Bekijk bestelling')}<ChevronRight className="size-3.5" aria-hidden="true" /></span>
    </Link>
  );
}

function Timeline({ request, status, now }) {
  const { t, locale } = useBusinessLocalization();
  const at = Object.fromEntries((request.events ?? []).map((e) => [e.status, e.at]));
  const exception = EXCEPTIONS.includes(status) ? status : null;
  const reached = exception ? FLOW.filter((s) => at[s]) : FLOW.slice(0, Math.max(1, FLOW.indexOf(status) + 1));
  const steps = exception ? [...reached, exception] : FLOW;
  return (
    <ol className="space-y-2.5" data-testid="order-timeline">
      {steps.map((s) => {
        const done = !!at[s] || s === 'requested'; // only committed events count as done
        const label = s === 'requested' ? t('orders.step.placed', 'Bestelling geplaatst') : t(`orders.status.${s}`, s);
        const sub = at[s] ? stamp(at[s], locale) : s === 'requested' ? stamp(request.created_at, locale) : t('orders.notStarted', 'Nog niet gestart');
        return (
          <li key={s} className="flex items-start gap-2.5" data-testid="order-step" data-step={s} data-done={done ? 'true' : 'false'}>
            {done ? <CheckCircle2 className={cn('mt-0.5 size-4 shrink-0', s === exception && s !== 'delivered' ? 'text-muted-foreground' : 'text-success')} aria-hidden="true" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />}
            <div>
              <p className={cn('text-sm', done ? 'font-semibold text-navy' : 'text-muted-foreground')}>{label}</p>
              <p className="text-xs text-muted-foreground">{sub}</p>
            </div>
          </li>
        );
      })}
      {status === 'requested' && (
        <li className="flex items-start gap-2.5" data-testid="order-step" data-step="awaiting">
          <Clock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-warning">{t('orders.status.requested', 'Wacht op acceptatie')}</p>
            <p className="text-xs font-bold tabular-nums text-warning">{fill(t('orders.timeLeft', 'Nog {time}'), { time: countdown(request.expires_at, now) })}</p>
          </div>
        </li>
      )}
    </ol>
  );
}

const ACTION_LABEL = {
  accept: ['orders.action.accept', 'Accepteren'], decline: ['orders.action.decline', 'Weigeren'], start_preparing: ['orders.action.start_preparing', 'Start voorbereiding'],
  on_the_way: ['orders.action.on_the_way', 'Markeer als onderweg'], delivered: ['orders.action.delivered', 'Markeer als bezorgd'],
  issue: ['orders.action.issue', 'Probleem met bezorging'], cancel: ['orders.action.cancel', 'Bestelling annuleren'],
};
const CONFIRM = { decline: ['orders.confirm.decline', 'Wil je deze bestelling weigeren?', 'orders.confirm.yesDecline', 'Ja, weigeren'], delivered: ['orders.confirm.delivered', 'Weet je zeker dat de bestelling is bezorgd?', 'orders.confirm.yes', 'Ja, bevestigen'], cancel: ['orders.confirm.cancel', 'Wil je deze bestelling annuleren?', 'orders.confirm.yes', 'Ja, bevestigen'], issue: ['orders.confirm.issue', 'Wat is het probleem met de bezorging?', 'orders.confirm.yes', 'Ja, bevestigen'] };

/** The full order: timeline, details and only the next valid action(s). */
export function OrderDetail({ request, locationId, onChanged, showGift = true }) {
  const { t, locale } = useBusinessLocalization();
  const now = useNow();
  const [confirming, setConfirming] = useState(null);
  const [agreed, setAgreed] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const status = liveStatus(request, now);
  const actions = status === 'expired' ? [] : (request.actions ?? []);
  const respond = useMutation({
    mutationFn: (body) => deliveryApi.respond(locationId, request.id, { expected: request.status, ...body }).then((r) => r.data),
    onSuccess: () => { setError(''); setConfirming(null); setAgreed(null); setNote(''); onChanged?.(); },
    onError: (e) => {
      const code = e?.response?.data?.error;
      setError(t(`orders.err.${code}`, t('orders.err.generic', 'De status kon niet worden bijgewerkt. Probeer het opnieuw.')));
      setConfirming(null);
      onChanged?.(); // refresh server truth
    },
  });
  const run = (action, extra = {}) => respond.mutate({ action, ...extra });
  const address = [request.street, `${request.house_number}${request.house_suffix ? ` ${request.house_suffix}` : ''}`].filter(Boolean).join(' ');
  const title = locale === 'en' ? request.gift?.title_en || request.gift?.title_nl : request.gift?.title_nl || request.gift?.title_en;
  const primary = actions.find((a) => ['accept', 'start_preparing', 'on_the_way', 'delivered'].includes(a));
  const secondary = actions.filter((a) => a !== primary);

  return (
    <div className={cn('space-y-4 rounded-2xl border p-4', TONE[status])} data-testid="delivery-request" data-status={status}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <OrderStatusLabel status={status} />
          {showGift && <p className="mt-1 text-sm font-semibold text-navy">{request.reference ? `${request.reference} · ` : ''}{title}{request.gift?.recipient_name ? ` · ${request.gift.recipient_name}` : ''}</p>}
        </div>
        {status === 'requested' && (
          <span className="text-right text-xs font-semibold text-warning" data-testid="delivery-request-deadline">
            {fill(t('delivery.deadline', 'Reageer vóór {time}'), { time: hhmm(request.expires_at, locale) })}
          </span>
        )}
      </div>

      <Timeline request={request} status={status} now={now} />

      <dl className="space-y-1.5 text-sm text-navy">
        <div className="flex gap-2"><Truck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>{request.agreed_date
            ? fill(t('delivery.agreedMoment', 'Afgesproken: {when}'), { when: formatMoment(request.agreed_date, request.agreed_window_start, request.agreed_window_end, locale) })
            : fill(t('delivery.requestedMoment', 'Gevraagd: {when}'), { when: formatMoment(request.preferred_date, request.window_start, request.window_end, locale) })}</span>
        </div>
        <div className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span><span className="sr-only">{t('orders.address', 'Bezorgadres')}: </span>{address}, {request.full_postcode}{request.city ? ` ${request.city}` : ''}</span>
        </div>
        {request.phone && (
          <div className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <a href={`tel:${request.phone}`} className="font-semibold text-primary underline-offset-2 hover:underline">{request.phone}</a>
          </div>
        )}
        {request.issue_note && <p className="text-xs text-destructive">{request.issue_note}</p>}
      </dl>

      {confirming ? (
        <div className="space-y-2 rounded-xl border border-border bg-background p-3" data-testid="order-confirm">
          <p className="text-sm font-semibold text-navy">{t(CONFIRM[confirming][0], CONFIRM[confirming][1])}</p>
          {confirming === 'issue' && <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} data-testid="order-issue-note" />}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setConfirming(null)} disabled={respond.isPending}>{t('orders.confirm.back', 'Annuleren')}</Button>
            <Button onClick={() => run(confirming, confirming === 'issue' ? { note } : {})} disabled={respond.isPending} data-testid="order-confirm-yes">
              {respond.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{t(CONFIRM[confirming][2], CONFIRM[confirming][3])}
            </Button>
          </div>
        </div>
      ) : actions.length > 0 && (
        <div className="space-y-2">
          <div className={cn('grid gap-2', primary && secondary.includes('decline') ? 'grid-cols-2' : 'grid-cols-1')}>
            {primary && (
              <Button onClick={() => (CONFIRM[primary] ? setConfirming(primary) : run(primary))} disabled={respond.isPending} className="h-11 rounded-xl font-semibold" data-testid={`order-action-${primary}`}>
                {respond.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{t(...ACTION_LABEL[primary])}
              </Button>
            )}
            {secondary.includes('decline') && (
              <Button variant="outline" onClick={() => setConfirming('decline')} disabled={respond.isPending} className="h-11 rounded-xl font-semibold" data-testid="order-action-decline">{t(...ACTION_LABEL.decline)}</Button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {secondary.filter((a) => a !== 'decline').map((a) => (
              <button key={a} type="button" onClick={() => setConfirming(a)} disabled={respond.isPending} className="min-h-9 text-xs font-semibold text-muted-foreground underline-offset-2 hover:underline" data-testid={`order-action-${a}`}>{t(...ACTION_LABEL[a])}</button>
            ))}
          </div>
          {status === 'requested' && (agreed === null ? (
            <button type="button" onClick={() => setAgreed({ date: request.preferred_date, start: request.window_start, end: request.window_end })} className="text-xs font-semibold text-primary underline-offset-2 hover:underline" data-testid="delivery-other-time">
              {t('delivery.otherTime', 'Telefonisch een ander moment afgesproken?')}
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-border bg-background p-3">
              <p className="text-xs text-muted-foreground">{t('delivery.otherTimeHint', '')}</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs">{t('delivery.agreedDate', 'Datum')}<Input type="date" value={agreed.date} onChange={(e) => setAgreed({ ...agreed, date: e.target.value })} className="w-40" /></label>
                <label className="text-xs">{t('delivery.agreedFrom', 'Van')}<Input type="time" value={agreed.start} onChange={(e) => setAgreed({ ...agreed, start: e.target.value })} className="w-28" /></label>
                <label className="text-xs">{t('delivery.agreedTo', 'Tot')}<Input type="time" value={agreed.end} onChange={(e) => setAgreed({ ...agreed, end: e.target.value })} className="w-28" /></label>
              </div>
              <Button size="sm" onClick={() => run('accept', { agreed_date: agreed.date, agreed_window_start: agreed.start, agreed_window_end: agreed.end })} disabled={respond.isPending} data-testid="delivery-accept-agreed">
                {t('delivery.acceptAgreed', 'Accepteer met dit moment')}
              </Button>
            </div>
          ))}
        </div>
      )}
      {['confirmed', 'preparing', 'on_the_way', 'delivered'].includes(status) && <p className="text-xs text-muted-foreground">{t('delivery.confirmedNote', '')}</p>}
      {['declined', 'cancelled', 'expired', 'delivery_issue'].includes(status) && <p className="text-xs text-muted-foreground">{t('orders.giftStaysValid', 'De betaalde Gift blijft geldig.')}</p>}
      {error && <p role="alert" className="text-xs font-medium text-destructive" data-testid="delivery-error">{error}</p>}
    </div>
  );
}

/** 227 name kept: the full order card. */
export const DeliveryRequestCard = OrderDetail;

/** Open orders at the top of Sales (renders nothing when there are none). */
export function DeliveryInbox({ locationId }) {
  const { t } = useBusinessLocalization();
  const { data } = useQuery({
    queryKey: ['delivery-requests', locationId, 'open'],
    queryFn: () => deliveryApi.listRequests(locationId, { filter: 'open' }).then((r) => r.data),
    enabled: !!locationId,
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });
  const open = (data?.requests ?? []).filter((r) => ['requested', 'confirmed', 'preparing', 'on_the_way'].includes(r.status));
  if (!open.length) return null;
  return (
    <section className="space-y-2" aria-labelledby="delivery-inbox-title" data-testid="delivery-inbox">
      <div className="flex items-center justify-between">
        <h2 id="delivery-inbox-title" className="flex items-center gap-1.5 text-sm font-bold text-navy"><Truck className="size-4 text-primary" aria-hidden="true" />{t('delivery.inbox.title', 'Bezorgverzoeken')}</h2>
        <Link href="/business/orders" className="text-xs font-bold text-primary">{t('orders.viewAll', 'Bekijk alles')}</Link>
      </div>
      {open.map((r) => <OrderSummaryCard key={r.id} request={r} />)}
    </section>
  );
}

/** A sold Gift's delivery orders on the sale detail (renders nothing for a Gift without delivery). */
export function SaleDeliverySection({ locationId, instanceId }) {
  const { t } = useBusinessLocalization();
  const qc = useQueryClient();
  const key = ['sale-delivery', locationId, instanceId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => deliveryApi.forSale(locationId, instanceId).then((r) => r.data),
    enabled: !!locationId && !!instanceId,
    refetchInterval: 15000,
  });
  if (!data?.entitled) return null;
  return (
    <section className="space-y-2" data-testid="sale-delivery">
      <h2 className="flex items-center gap-1.5 text-sm font-bold text-navy"><Truck className="size-4 text-primary" aria-hidden="true" />{t('delivery.saleSection', 'Thuisbezorging')}</h2>
      <p className="text-xs text-muted-foreground">{fill(t('delivery.salePc4', 'Bezorggebied (postcode): {pc4}'), { pc4: data.recipient_pc4 ?? '' })}</p>
      {data.requests.length === 0 && <p className="text-sm text-muted-foreground">{t('delivery.saleNone', 'Nog geen bezorging aangevraagd.')}</p>}
      {data.requests.map((r) => <OrderDetail key={r.id} request={r} locationId={locationId} showGift={false} onChanged={() => qc.invalidateQueries({ queryKey: key })} />)}
    </section>
  );
}
