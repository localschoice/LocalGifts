/**
 * One shared "what badge does this Given instance show" function, used by both the list card and the detail screen so the two can never
 * disagree. LocalGifts 1.0 section 8: the badge shows the DELIVERY status the server derives (`item.delivery_status`: Ready to share /
 * Scheduled / Sending / Accepted by email provider / Delivery failed / Cancelled / Gift opened). The money outcomes (Used / Expired /
 * Refunded) are not delivery statuses and keep their own badges. `t` (optional) translates the label; without it the English text is used.
 */
import { closedKindOfInstance } from '@/lib/voucher/closedStatus';

const DELIVERY_BADGES = {
  ready_to_share: { label: 'Ready to share', className: 'bg-emerald-100 text-emerald-800' },
  scheduled: { label: 'Scheduled', className: 'bg-orange-100 text-orange-800' },
  sending: { label: 'Sending…', className: 'bg-sky-100 text-sky-800' },
  accepted_by_email_provider: { label: 'Accepted by email provider', className: 'bg-emerald-100 text-emerald-800' },
  delivery_failed: { label: 'Delivery failed', className: 'bg-destructive/10 text-destructive' },
  cancelled: { label: 'Cancelled', className: 'bg-muted text-muted-foreground' },
  gift_opened: { label: 'Gift opened', className: 'bg-violet-100 text-violet-800' },
  sent: { label: 'Sent', className: 'bg-emerald-100 text-emerald-800' },
};

const MONEY_BADGES = {
  redeemed: { label: 'Used', className: 'bg-violet-100 text-violet-800' },
  expired: { label: 'Expired', className: 'bg-muted text-muted-foreground' },
  refunded: { label: 'Refunded', className: 'bg-rose-100 text-rose-800' },
  // ONE MASTER 13 Nov §10: partly spent Value is its own state, not "Sent" and not "Used".
  partially_redeemed: { label: 'Partly used', className: 'bg-amber-100 text-amber-900' },
  // 27 Nov 2026 (client item 2): a voucher cancelled by LocalGifts (was shown as the raw word "cancelled").
  cancelled: { label: 'Cancelled', className: 'bg-muted text-muted-foreground', key: 'mygifts.badge.cancelled' },
};

export function givenStatusBadge(item, t) {
  const tr = (key, fallback) => (t ? t(key, fallback) : fallback);
  // Client answer 6 (30 Nov 2026): a refund the payment provider has not confirmed yet is "Refund pending", never "Refunded".
  if (item.refund_pending) return { label: tr('given.status.refund_pending', 'Refund pending'), className: 'bg-amber-100 text-amber-900' };
  const status = closedKindOfInstance(item) === 'expired' ? 'expired' : item.status; // a passed validity date reads Expired right away
  const money = MONEY_BADGES[status];
  if (money) return { label: tr(money.key ?? `given.status.${status}`, money.label), className: money.className };
  // `schedule_cancelled_at` is the one place "Cancelled" is derived from for older payloads: `status` itself never changes on cancel.
  const key = item.delivery_status ?? (item.status === 'scheduled' && item.schedule_cancelled_at ? 'cancelled' : null);
  const delivery = key ? DELIVERY_BADGES[key] : null;
  if (delivery) return { label: tr(`delivery.status.${key}`, delivery.label), className: delivery.className };
  switch (item.status) {
    case 'scheduled':
      return { label: tr('delivery.status.scheduled', 'Scheduled'), className: 'bg-orange-100 text-orange-800' };
    case 'delivered':
    case 'partially_redeemed':
      return { label: tr('delivery.status.sent', 'Sent'), className: 'bg-emerald-100 text-emerald-800' };
    case 'delivery_failed':
      return { label: tr('delivery.status.delivery_failed', 'Delivery failed'), className: 'bg-destructive/10 text-destructive' };
    default:
      return { label: item.status, className: 'bg-muted text-muted-foreground' };
  }
}
