/**
 * LocalGifts 1.0 section 9 - helpers for the Gift Calendar's link into Give and its status wording. No React (the resume helper writes the
 * calendar context store).
 */
import { useCalendarContextStore } from '@/stores/calendarContextStore';

/**
 * "Find a gift" for a calendar moment: opens Give on the right Moment with the occasion and the person already known (so they are not asked again),
 * and says which calendar entry the gift is for so the purchase can be linked back to it. Same shape the reminder email/notification links use
 * (BACKEND/jobs/lgCalendarReminders.js:giveEntryPath).
 */
export function giveEntryHref(moment) {
  const params = new URLSearchParams();
  if (moment.moment_key) params.set('moment', moment.moment_key);
  if (moment.give_occasion_key) params.set('occasion', moment.give_occasion_key);
  if (moment.person_name) params.set('recipient', moment.person_name);
  if (moment.relationship) params.set('relationship', moment.relationship);
  params.set('cal_type', moment.type);
  params.set('cal_id', moment.id);
  params.set('cal_year', String(moment.year));
  if (moment.date) params.set('cal_date', moment.date);
  return `/give/wish?${params.toString()}`;
}

/** The status wording of the brief (Gift Needed / Gift Arranged / Ready to Share / Delivery Scheduled / Gift Sent): key, English fallback, tone. */
export const CALENDAR_STATUS_META = {
  needed: { key: 'calendar.status.needed', label: 'Gift needed', tone: 'bg-orange-100 text-orange-800' },
  arranged: { key: 'calendar.status.arranged', label: 'Gift arranged', tone: 'bg-sky-100 text-sky-800' },
  ready_to_share: { key: 'calendar.status.ready_to_share', label: 'Ready to share', tone: 'bg-emerald-100 text-emerald-800' },
  delivery_scheduled: { key: 'calendar.status.delivery_scheduled', label: 'Delivery scheduled', tone: 'bg-violet-100 text-violet-800' },
  sent: { key: 'calendar.status.sent', label: 'Gift sent', tone: 'bg-emerald-100 text-emerald-800' },
};

export const OCCASION_KINDS = ['birthday', 'anniversary', 'other'];
export const REMINDER_OPTIONS = ['1_month', '2_weeks', '1_week', '3_days', 'same_day'];
export const RELATIONSHIP_KEYS = ['partner', 'family', 'friend', 'colleague', 'other'];

/** The title of an occasion: "Emma's birthday" / "Emma: Housewarming" / a holiday's own name. */
export function occasionTitle(moment, locale, t) {
  if (moment.type === 'holiday') return locale === 'nl' ? moment.name_nl : moment.name_en;
  if (moment.scope === 'annual') return moment.occasion_label || moment.name_en; // own yearly occasion without a person (caladd, migration 243)
  const who = moment.person_name || moment.name_en;
  if (moment.kind === 'birthday') return t('calendar.title.birthday', "{name}'s birthday").replace('{name}', who);
  if (moment.kind === 'anniversary') return t('calendar.title.anniversary', "{name}'s anniversary").replace('{name}', who);
  return `${who}: ${moment.occasion_label || t('calendar.kind.other', 'Other occasion')}`;
}

// ─── Gift Calendar v1 (client brief 26 Nov 2026): month indicators, date details, list ───

const DAY_MS = 86400000;
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Every local date ("YYYY-MM-DD") a moment covers: one for a single day, each day of a multi-day annual occurrence (end_date). */
export function daysOfMoment(moment) {
  const start = Date.parse(`${moment.date}T00:00:00Z`);
  const end = moment.end_date ? Date.parse(`${moment.end_date}T00:00:00Z`) : start;
  const out = [];
  for (let t = start; t <= end && out.length < 40; t += DAY_MS) out.push(keyOf(t));
  return out;
}

/**
 * Per date: { personal: [moments], annual: [moments], standalone: [gifts] }. A personal / annual occasion counts once per date (distinct by type +
 * id), a multi-day occurrence appears on every day it spans.
 */
export function buildDayIndex(moments, standaloneGifts) {
  const map = new Map();
  const day = (k) => {
    if (!map.has(k)) map.set(k, { personal: [], annual: [], standalone: [], seen: new Set() });
    return map.get(k);
  };
  for (const moment of moments ?? []) {
    const kind = moment.type === 'holiday' || moment.scope === 'annual' ? 'annual' : 'personal';
    for (const k of daysOfMoment(moment)) {
      const d = day(k);
      const id = `${moment.type}:${moment.id}`;
      if (d.seen.has(id)) continue;
      d.seen.add(id);
      d[kind].push(moment);
    }
  }
  for (const gift of standaloneGifts ?? []) if (gift.date) day(gift.date).standalone.push(gift);
  return map;
}

/** Number on an indicator core: none for one record, 2-9 as is, 10 or more as "9+". */
export function indicatorText(count) {
  if (count <= 1) return '';
  return count >= 10 ? '9+' : String(count);
}

/** "opened" when every standalone Gift on the date is opened, "unopened" when none is, else "mixed". */
export function standaloneState(gifts) {
  const opened = gifts.filter((g) => g.opened).length;
  if (opened === 0) return 'unopened';
  return opened === gifts.length ? 'opened' : 'mixed';
}

/** Distinct active paid Gifts on a date: those under its occasions plus its standalone Gifts. */
export function dayGiftCount(day) {
  const ids = new Set();
  for (const m of [...day.personal, ...day.annual]) for (const g of m.gifts ?? []) ids.add(g.id);
  for (const g of day.standalone) ids.add(g.id);
  return ids.size;
}

/** Where a bought Gift opens: a gift for someone else in Given, a purchase for yourself in My Gifts. */
export function giftHref(gift) {
  return gift.is_gift === false ? `/my-gifts/${gift.id}` : `/given/${gift.id}`;
}

/** The words for one Gift's status (brief: Ingepland / Verstuurd / Geopend; Geregeld for paid, not sent yet). */
export const GIFT_STATUS_META = {
  scheduled: { key: 'calendar.v1.gift.scheduled', label: 'Scheduled' },
  sent: { key: 'calendar.v1.gift.sent', label: 'Sent' },
  opened: { key: 'calendar.v1.gift.opened', label: 'Opened' },
  arranged: { key: 'calendar.v1.gift.arranged', label: 'Arranged' },
};

/**
 * "Doorgaan": resume the checkout the API linked to this moment (open_checkout). The checkout screens resume the intent stored for the Gift in
 * sessionStorage (hooks/useCheckoutIntent.js), so store it there and return the route to open. Null without a linked open checkout.
 */
export function resumeCheckoutHref(moment) {
  const c = moment?.open_checkout;
  if (!c?.intent_id || !c?.gift_id) return null;
  return `/checkout/${c.gift_id}/personalise/${c.is_gift === false ? 'self' : 'now'}`;
}

export function rememberCheckoutToResume(moment) {
  const c = moment?.open_checkout;
  if (!c?.intent_id || !c?.gift_id) return;
  try { sessionStorage.setItem(`lg-checkout-intent-${c.gift_id}`, c.intent_id); } catch { /* storage blocked: the checkout starts a fresh draft */ }
  // The resumed checkout is for this moment too: its delivery step preselects scheduled delivery on the moment's date (27 Nov 2026).
  if ((moment.type === 'holiday' || moment.type === 'personal_date') && moment.id && Number.isInteger(Number(moment.year))) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(moment.date ?? '') ? moment.date : null;
    useCalendarContextStore.getState().set(moment.type, moment.id, Number(moment.year), date);
  }
}
