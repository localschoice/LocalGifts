'use client';

/**
 * Review #6 — ONE shared "Gift journey" timeline for every My Gifts detail
 * screen (Received, Bought for myself, Given, History), so the three roles
 * and every status read from the same events instead of each screen
 * hand-rolling its own partial timeline.
 *
 * Events come straight from real columns the Business app and Admin also
 * read (created_at, scheduled_at, delivered_at, revealed_at, the successful
 * rows in gift_redemptions, refunded_at, expires_at) — nothing here is a
 * separate source of truth. Role-appropriate: a recipient sees "Received",
 * the sender sees "Sent"; neither ever sees a QR/code here.
 *
 * @param {object} props
 * @param {object} props.data  — the detail response (GET /api/lg/me/gifts/:id or /me/given/:id)
 * @param {'received'|'self'|'given'} props.role
 */
import { Check, Circle, Info, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuro, formatDateTime } from '@/lib/formatCustomer';

export function buildGiftJourney(data, role, t) {
  const events = [];
  const isValue = data.type === 'value';
  const cancelledSchedule = data.status === 'scheduled' && !!data.schedule_cancelled_at;

  if (role === 'received') {
    // The recipient's journey starts when the Gift reached them.
    if (data.delivered_at) events.push({ key: 'received', label: t('journey.received', 'Gift received'), at: data.delivered_at, state: 'done' });
  } else {
    events.push({ key: 'purchased', label: t('journey.purchased', 'Purchased'), at: data.created_at, state: 'done' });
  }

  if (role === 'given') {
    if (data.delivery_mode === 'scheduled' && data.scheduled_at) {
      if (cancelledSchedule) {
        events.push({ key: 'scheduled', label: t('journey.delivery_cancelled', 'Delivery cancelled'), at: data.schedule_cancelled_at, state: 'bad' });
      } else if (data.status === 'scheduled') {
        events.push({ key: 'scheduled', label: t('journey.scheduled_for', 'Scheduled to be sent'), at: data.scheduled_at, state: 'pending' });
      } else {
        events.push({ key: 'scheduled', label: t('journey.scheduled', 'Scheduled'), at: data.scheduled_at, state: 'done' });
      }
    }
    if (data.status === 'delivery_failed') {
      events.push({ key: 'sent', label: t('journey.delivery_failed', 'Delivery failed — will be retried'), at: null, state: 'bad' });
    } else if (data.delivered_at && data.status !== 'scheduled') {
      events.push({ key: 'sent', label: data.delivery_mode === 'share' ? t('journey.ready_to_share', 'Ready to share') : t('journey.sent', 'Sent'), at: data.delivered_at, state: 'done' });
    }
  }

  const delivered = role === 'received' ? !!data.delivered_at : !!data.delivered_at && data.status !== 'scheduled' && data.status !== 'delivery_failed';
  if (role !== 'self' && delivered) {
    events.push(data.revealed_at
      ? { key: 'opened', label: t('journey.opened', 'Opened'), at: data.revealed_at, state: 'done' }
      : { key: 'opened', label: t('journey.not_opened', 'Not opened yet'), at: null, state: 'pending' });
  }

  // Recipient: once opened and still usable, the Gift is ready to use.
  if (role === 'received' && data.revealed_at && ['delivered', 'active', 'partially_redeemed'].includes(data.status)) {
    events.push({ key: 'ready', label: t('journey.ready', 'Ready to use'), at: data.revealed_at, state: 'done' });
  }

  for (const [i, r] of (data.redemptions ?? []).entries()) {
    const parts = [];
    if (isValue && r.amount_cents != null) parts.push(`${formatEuro(r.amount_cents)} ${t('journey.used_amount', 'used')}`);
    if (isValue && r.balance_after_cents != null) parts.push(`${formatEuro(r.balance_after_cents)} ${t('journey.remaining', 'remaining')}`);
    events.push({
      key: `redeemed-${i}`,
      label: isValue && r.balance_after_cents != null && r.balance_after_cents > 0 ? t('journey.partially_used', 'Partially used') : t('journey.used', 'Used'),
      at: r.redeemed_at,
      detail: parts.join(' · '),
      state: 'done',
    });
  }

  // Review #1 - the recipient's optional reaction is part of the shared journey.
  if (data.reaction?.reacted_at) {
    events.push({
      key: 'reaction',
      label: role === 'given'
        ? t('journey.reacted_other', '{name} reacted').replace('{name}', data.recipient_name || t('journey.recipient', 'The recipient'))
        : t('journey.reacted_you', 'You reacted'),
      at: data.reaction.reacted_at,
      detail: [data.reaction.emoji, data.reaction.message].filter(Boolean).join(' '),
      state: 'done',
    });
  }

  // Review #1/#10 - when the Gift (or its business) stopped being sold / became not redeemable, with the real time.
  const rank = { live: 0, stopped_for_sale: 1, not_redeemable: 2 };
  const candidates = [data.gift, data.location].filter((x) => x?.availability_state && x.availability_state !== 'live');
  const worst = candidates.sort((a, b) => (rank[b.availability_state] ?? 0) - (rank[a.availability_state] ?? 0))[0];
  if (worst && !['redeemed', 'refunded', 'cancelled', 'expired'].includes(data.status)) {
    const blocked = worst.availability_state === 'not_redeemable';
    events.push({
      key: 'unavailable',
      label: blocked ? t('journey.not_redeemable', 'No longer redeemable') : t('journey.stopped_for_sale', 'No longer for sale'),
      at: worst.availability_changed_at ?? null,
      detail: blocked ? '' : t('journey.stopped_note', 'Your Gift stays valid.'),
      state: blocked ? 'bad' : 'info',
    });
  }

  // A3 + A4: Home Delivery order attempts, from committed order events only. Delivered is NOT redemption (that stays above).
  for (const order of data.delivery_orders ?? []) {
    for (const e of order.events ?? []) {
      const exception = ['declined', 'expired', 'cancelled', 'delivery_issue'].includes(e.status);
      events.push({
        key: `order-${order.id}-${e.status}`,
        label: e.status === 'requested' ? t('order.status.placed', 'Delivery order placed') : t(`order.status.${e.status}`, e.status),
        detail: order.reference ?? '',
        at: e.at,
        state: exception ? 'bad' : 'done',
      });
    }
    if (order.status === 'requested') {
      events.push({ key: `order-${order.id}-awaiting`, label: t('order.status.requested', 'Awaiting acceptance'), detail: order.reference ?? '', at: null, state: 'pending' });
    }
  }
  // Client answer 6 (30 Nov 2026): until the payment provider confirmed the refund it is pending, not refunded.
  if (data.refund_pending && data.status !== 'refunded') {
    events.push({ key: 'refund_pending', label: t('journey.refund_pending', 'Refund pending'), at: null, state: 'pending' });
  }
  if (data.status === 'refunded') {
    events.push({
      key: 'refunded', label: t('journey.refunded', 'Refunded'), at: data.refunded_at ?? data.updated_at,
      detail: data.refunded_amount_cents != null ? formatEuro(data.refunded_amount_cents) : '', state: 'bad',
    });
  }
  if (data.status === 'cancelled') {
    events.push({ key: 'cancelled', label: t('journey.cancelled', 'Cancelled'), at: data.updated_at, state: 'bad' });
  }
  if (data.status === 'expired') {
    events.push({ key: 'expired', label: t('journey.expired', 'Expired'), at: data.expires_at ?? data.updated_at, state: 'bad' });
  }
  return events;
}

const DOT = {
  done: { icon: Check, cls: 'bg-emerald-500 text-white' },
  pending: { icon: Circle, cls: 'bg-muted text-muted-foreground' },
  bad: { icon: X, cls: 'bg-destructive/10 text-destructive' },
  info: { icon: Info, cls: 'bg-amber-100 text-amber-700' },
};

/** @param {(e: object) => boolean} [props.filter] keeps only these events (the redemption success screen on a Gift link has no open/purchase dates) */
export function GiftJourney({ data, role, className = '', filter }) {
  const { t } = useLocalization();
  const all = buildGiftJourney(data, role, t);
  const events = filter ? all.filter(filter) : all;
  if (!events.length) return null;

  return (
    <section className={className} aria-label={t('journey.title', 'Gift journey')} data-testid="gift-journey">
      <h3 className="mb-3 text-base font-bold">{t('journey.title', 'Gift journey')}</h3>
      <ol className="text-left">
        {events.map((e, i) => {
          const { icon: Icon, cls } = DOT[e.state];
          const last = i === events.length - 1;
          return (
            <li key={e.key} className="relative flex gap-3.5 pb-5 last:pb-0">
              {!last && <span aria-hidden="true" className={`absolute left-4 top-8 h-[calc(100%-1.5rem)] w-0.5 -translate-x-1/2 ${e.state === 'done' && events[i + 1].state === 'done' ? 'bg-emerald-500' : 'bg-border'}`} />}
              <span className={`z-10 flex size-8 shrink-0 items-center justify-center rounded-full ${cls}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className={`text-sm leading-tight ${e.state === 'pending' ? 'text-muted-foreground' : 'font-semibold'}`}>{e.label}</p>
                {e.at && <p className="text-xs text-muted-foreground">{formatDateTime(e.at)}</p>}
                {e.detail && <p className="mt-0.5 text-sm">{e.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
