/**
 * jobs/lgCalendarReminders.js
 *
 * Gift Calendar reminders (review-doc item 7; LocalGifts 1.0 section 9). For every customer who uses the calendar, an upcoming moment whose gift is
 * still "needed" and that is now exactly at its reminder lead time gets a reminder: an IN-APP notification (the customer's activity feed) and/or an
 * email, per the customer's channel settings. The lead times are the occasion's own `reminder_offsets` (migration 243: several, e.g. 7 and 1 days
 * before, or none), else its old single `reminder_timing`, else the customer's default (1 week). An annual holiday the customer follows keeps its
 * offsets on its customer_holiday_preferences row. A multi-day holiday counts from its first local date.
 *
 *  - Only moments whose status is still `needed` are reminded: after a purchase the buy reminders stop (brief). A reminder is a nudge only; it
 *    never creates a purchase or starts a delivery, and scheduled deliveries are a separate system.
 *  - "Today" is the customer's local day (Europe/Amsterdam; see lib/calendarDates.js), so a reminder never fires a day early or late around midnight
 *    or a daylight-saving change, and a 29 February occasion is handled in non-leap years.
 *  - No double sends: each channel claims a row in `activities` with a unique dedup key (moment + year + lead time + occurrence date + channel)
 *    BEFORE sending; running the sweep twice in one day (a retry, an overlapping run) cannot notify the same moment and offset twice. A failed email
 *    releases its claim so the next run retries it. The occurrence date is part of the key, so after an edit moves the date the new date is
 *    reminded once; nothing is queued in advance, so an edited or deleted occasion never sends an outdated reminder.
 *  - Only customers with a real signal of having used the calendar are swept (a saved person/date, a holiday preference or a reminder-settings
 *    row): proactively notifying someone who never touched it would be unsolicited.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listCalendarMoments, getReminderSettings } from '../services/giftCalendar.service.js';
import { createActivity } from '../services/activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { sendLgCalendarReminderEmail } from '../lib/email.js';
import { effectiveReminderOffsets, isMissingOffsetsColumn } from '../lib/calendarReminderOffsets.js';

/** The title of a moment in the customer's language: "Emma's birthday", "Emma: Housewarming", or the holiday's own name. */
export function momentTitle(moment, locale = 'nl') {
  const en = locale === 'en';
  if (moment.type === 'holiday') return en ? moment.name_en : moment.name_nl;
  if (moment.scope === 'annual') return moment.occasion_label || moment.name_en; // the customer's own yearly occasion, no person
  const who = moment.person_name || moment.name_en;
  if (moment.kind === 'birthday') return en ? `${who}'s birthday` : `Verjaardag van ${who}`;
  if (moment.kind === 'anniversary') return en ? `${who}'s anniversary` : `Jubileum van ${who}`;
  return `${who}: ${moment.occasion_label ?? (en ? 'Occasion' : 'Gelegenheid')}`;
}

/** Where "Find a gift" opens: Give with the right Moment, the occasion, the person, and which calendar entry this gift is for. Relative path + query. */
export function giveEntryPath(moment) {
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

/**
 * The customer's own reminder offsets (migration 243): per personal date and per followed holiday, keyed `type:id`. Before 243 is applied the column
 * is missing: an empty map, so every moment falls back to its old single timing.
 */
async function loadReminderOffsets(customerId) {
  const out = new Map();
  const [dates, prefs] = await Promise.all([
    supabaseAdmin.from('customer_personal_dates').select('id, reminder_offsets').eq('customer_id', customerId),
    supabaseAdmin.from('customer_holiday_preferences').select('holiday_id, reminder_offsets').eq('customer_id', customerId),
  ]);
  for (const res of [dates, prefs]) if (res.error && !isMissingOffsetsColumn(res.error)) throw res.error;
  for (const d of dates.data ?? []) if (Array.isArray(d.reminder_offsets)) out.set(`personal_date:${d.id}`, d.reminder_offsets);
  for (const p of prefs.data ?? []) if (Array.isArray(p.reminder_offsets)) out.set(`holiday:${p.holiday_id}`, p.reminder_offsets);
  return out;
}

/** The lead times (days before) this moment is reminded on. Exported for tests. */
export function leadDaysFor(moment, settings, offsetsByMoment = new Map()) {
  const own = offsetsByMoment.get(`${moment.type}:${moment.id}`);
  return effectiveReminderOffsets({ reminder_offsets: own, reminder_timing: moment.reminder_timing }, settings);
}

/** The reminders due today: one per moment whose gift is still needed and whose days-to-go is one of its offsets (each offset once). */
export function dueReminders(moments, settings, offsetsByMoment = new Map()) {
  return moments
    .filter((m) => m.status === 'needed' && leadDaysFor(m, settings, offsetsByMoment).includes(m.days_remaining))
    .map((m) => ({ moment: m, lead: m.days_remaining }));
}

/** Dedup keys of one reminder: the current one (with the occurrence date) and the pre-243 one (without), per channel. */
export function reminderKeys(moment, lead, channel) {
  const base = `cal-reminder:${moment.type}:${moment.id}:${moment.year}:${lead}`;
  return { key: `${base}:${moment.date}:${channel}`, legacyKey: `${base}:${channel}` };
}

async function getEngagedCustomerIds() {
  const [a, b, c, d] = await Promise.all([
    supabaseAdmin.from('customer_personal_dates').select('customer_id'),
    supabaseAdmin.from('customer_holiday_preferences').select('customer_id'),
    supabaseAdmin.from('customer_gift_reminder_settings').select('customer_id'),
    supabaseAdmin.from('calendar_people').select('customer_id'),
  ]);
  const ids = new Set();
  for (const res of [a, b, c, d]) for (const row of res.data ?? []) ids.add(row.customer_id);
  return [...ids];
}

async function claimExists(customerId, dedupKey) {
  const { data } = await supabaseAdmin.from('activities').select('id').eq('customer_id', customerId).eq('dedup_key', dedupKey).limit(1).maybeSingle();
  return !!data;
}

/** Already sent today? The current key, or the old key format if a run before this deploy sent it in the last two days. */
async function alreadySent(customerId, { key, legacyKey }) {
  if (await claimExists(customerId, key)) return true;
  const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabaseAdmin.from('activities').select('id').eq('customer_id', customerId).eq('dedup_key', legacyKey).gte('created_at', since).limit(1).maybeSingle();
  return !!data;
}

/** Reminders for one customer (exported for tests). Returns { inApp, email } counts. */
export async function sendRemindersForCustomer(customerId) {
  const out = { inApp: 0, email: 0 };
  const settings = await getReminderSettings(customerId);
  if (!settings.reminders_enabled) return out;

  const [moments, offsetsByMoment] = await Promise.all([listCalendarMoments({ customerId }), loadReminderOffsets(customerId)]);
  const due = dueReminders(moments, settings, offsetsByMoment);
  if (!due.length) return out;

  const { data: profile } = await supabaseAdmin.from('profiles').select('name, email, locale').eq('id', customerId).maybeSingle();
  const locale = profile?.locale === 'en' ? 'en' : 'nl';
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';

  for (const { moment, lead } of due) {
    const title = momentTitle(moment, locale);
    const inAppKeys = reminderKeys(moment, lead, 'in_app');
    const emailKeys = reminderKeys(moment, lead, 'email');
    const path = giveEntryPath(moment);
    const when = moment.days_remaining === 0
      ? (locale === 'en' ? 'is today' : 'is vandaag')
      : (locale === 'en' ? `is in ${moment.days_remaining} day${moment.days_remaining === 1 ? '' : 's'}` : `is over ${moment.days_remaining} dag${moment.days_remaining === 1 ? '' : 'en'}`);

    if (settings.channel_in_app && !(await alreadySent(customerId, inAppKeys))) {
      const row = await createActivity({
        customerId,
        type: ACTIVITY_TYPE.LG_CALENDAR_REMINDER,
        title: locale === 'en' ? `${title} ${when}` : `${title} ${when}`,
        description: locale === 'en' ? 'Find a gift in time.' : 'Vind op tijd een cadeau.',
        metadata: { calendar_type: moment.type, calendar_id: moment.id, calendar_year: moment.year, days_remaining: moment.days_remaining, give_path: path },
        channel: 'in_app',
        language: locale,
        dedupKey: inAppKeys.key,
      });
      if (row) out.inApp += 1;
    }

    if (settings.channel_email && profile?.email && !(await alreadySent(customerId, emailKeys))) {
      const claim = await createActivity({
        customerId,
        type: ACTIVITY_TYPE.LG_CALENDAR_REMINDER,
        title,
        description: 'email',
        metadata: { calendar_type: moment.type, calendar_id: moment.id, calendar_year: moment.year, days_remaining: moment.days_remaining },
        channel: 'email',
        language: locale,
        dedupKey: emailKeys.key,
      });
      if (!claim) continue; // lost the claim (a concurrent run): do not send twice
      try {
        await sendLgCalendarReminderEmail({
          to: profile.email,
          recipientName: profile.name,
          momentName: title,
          daysRemaining: moment.days_remaining,
          findGiftUrl: `${frontend}${path}`,
          locale,
        });
        out.email += 1;
      } catch (err) {
        await supabaseAdmin.from('activities').delete().eq('id', claim.id); // release the claim: the next run retries this email
        throw err;
      }
    }
  }
  return out;
}

export async function sendCalendarReminders() {
  const customerIds = await getEngagedCustomerIds();
  if (!customerIds.length) {
    console.log('[lgCalendarReminders] No engaged customers to sweep');
    return;
  }

  let inApp = 0;
  let email = 0;
  let failed = 0;
  for (const customerId of customerIds) {
    try {
      const r = await sendRemindersForCustomer(customerId);
      inApp += r.inApp;
      email += r.email;
    } catch (err) {
      console.error(`[lgCalendarReminders] Failed to process customer=${customerId}:`, err.message);
      failed++;
    }
  }
  console.log(`[lgCalendarReminders] Sent ${inApp} in-app and ${email} email reminder(s)${failed ? `, ${failed} customer(s) failed` : ''}`);
}
