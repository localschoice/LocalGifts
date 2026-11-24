/**
 * Business Home "Nu te doen" (Task 2, 18 Nov 2026): the urgent list, built only from existing records. `sortKey` is a real deadline or
 * moment where one exists, so the soonest comes first; items without a deadline follow in a fixed order.
 */
import { Truck, AlertTriangle, FileEdit, MailWarning } from 'lucide-react';
import { giftTitle } from '@/lib/giftTitle';

const TZ = 'Europe/Amsterdam';
const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), s);
const hhmm = (iso, locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayWindow = (date, start, end, locale) => `${new Date(`${date}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} ${start}–${end}`;

/** The urgent list, built only from existing records. `sortKey` = a real deadline / moment where one exists, so the soonest comes first. */
export function buildHomeTasks({ requests = [], gifts = [], dashboard = null, now = Date.now() }, t, locale) {
  const tasks = [];
  for (const r of requests) {
    if (r.status === 'requested' && new Date(r.expires_at).getTime() > now) {
      // A4 Order Management: an open Home Delivery request is an order that needs action (answer within 15 minutes).
      const minLeft = Math.max(0, Math.ceil((new Date(r.expires_at).getTime() - now) / 60000));
      const gift = locale === 'en' ? r.gift?.title_en || r.gift?.title_nl : r.gift?.title_nl || r.gift?.title_en;
      tasks.push({
        id: `dr-${r.id}`, tone: 'urgent', icon: Truck, sortKey: new Date(r.expires_at).getTime(), href: `/business/orders/${r.id}`,
        text: t('v2.home.task.orderAction', '1 order needs action'),
        detail: fill(t('v2.home.task.orderDetail', '{ref} · {gift} · {min} min left'), { ref: r.gift?.public_id ?? `#${String(r.id).slice(0, 8)}`, gift: gift ?? '', min: String(minLeft) }),
        cta: t('v2.home.task.viewOrder', 'View order'),
        deadline: fill(t('v2.home.task.deliveryRequest', 'Delivery request: respond before {time}'), { time: hhmm(r.expires_at, locale) }),
      });
    } else if (r.status === 'confirmed') {
      const date = r.agreed_date ?? r.preferred_date;
      const start = r.agreed_window_start ?? r.window_start;
      const end = r.agreed_window_end ?? r.window_end;
      tasks.push({ id: `dc-${r.id}`, tone: 'info', icon: Truck, sortKey: new Date(`${date}T${start}:00`).getTime(), href: r.gift_instance_id ? `/business/sales/${r.gift_instance_id}` : '/business/sales', text: fill(t('v2.home.task.deliveryConfirmed', 'Delivery on {when}'), { when: dayWindow(date, start, end, locale) }) });
    }
  }
  const late = now + 365 * 24 * 3600 * 1000; // no deadline: after every dated task, in this fixed order
  for (const g of gifts) {
    const title = giftTitle(g, locale) || t('v2.gifts.untitled', 'Untitled draft');
    if (g.status === 'draft' && g.review_request?.status === 'rejected') {
      tasks.push({ id: `gr-${g.id}`, tone: 'warning', icon: AlertTriangle, sortKey: late + 1, href: `/business/gifts/${g.id}`, text: fill(t('v2.home.task.giftRejected', '“{title}”: changes requested by LocalGifts'), { title }) });
    }
    if (g.pending_change?.status === 'changes_requested') {
      tasks.push({ id: `gc-${g.id}`, tone: 'warning', icon: AlertTriangle, sortKey: late + 2, href: `/business/gifts/${g.id}`, text: fill(t('v2.home.task.giftChange', '“{title}”: your change needs an update'), { title }) });
    }
  }
  const failed = dashboard?.attention_required?.delivery_failed_count ?? 0;
  if (failed > 0) tasks.push({ id: 'mail-failed', tone: 'warning', icon: MailWarning, sortKey: late + 3, href: '/business/sales', text: fill(t('v2.home.task.deliveryFailed', '{count} Gift email(s) could not be delivered'), { count: String(failed) }) });
  const drafts = gifts.filter((g) => g.status === 'draft' && !g.review_request).length;
  if (drafts > 0) tasks.push({ id: 'drafts', tone: 'info', icon: FileEdit, sortKey: late + 4, href: '/business/gifts?tab=drafts', text: fill(t('v2.home.task.drafts', '{count} draft Gift(s) to finish'), { count: String(drafts) }) });
  return tasks.sort((a, b) => a.sortKey - b.sortKey);
}

