/**
 * jobs/lgCalendarDateGapsNotice.js
 *
 * LG.pdf point 4 (30 Nov 2026): a daily check that emails Admin (ADMIN_NOTIFY_EMAIL, default support@localgifts.nl) when Gift Calendar
 * occasions whose date is entered per year have no date for this year or, from 1 September, next year (lib/calendarDateGaps.js).
 * No spam: nothing while all dates are set; an email when the list of missing dates changes, otherwise a reminder every 7 days while it
 * persists, and never more than one per Amsterdam day. What was last sent is kept in site_settings (key below); the email is sent before
 * that row is written, so a failed send is retried on the next run.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { adminAnnualDateGaps } from '../services/giftCalendar.service.js';
import { amsterdamToday } from '../lib/calendarDateGaps.js';
import { sendLgAdminCalendarDateGapsEmail } from '../lib/email.js';

export const NOTICE_KEY = 'calendar_date_gaps_notice';
const REMINDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const gapSignature = (items) => items.map((i) => `${i.id}:${i.missing_years.join('+')}`).sort().join('|');
const dayKey = (now) => { const t = amsterdamToday(now); return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`; };

async function readState() {
  const { data, error } = await supabaseAdmin.from('site_settings').select('value').eq('key', NOTICE_KEY).maybeSingle();
  if (error) throw error;
  return data?.value && typeof data.value === 'object' ? data.value : {};
}

async function writeState(value) {
  const { error } = await supabaseAdmin.from('site_settings').upsert({ key: NOTICE_KEY, value, updated_by: 'system' }, { onConflict: 'key' });
  if (error) throw error;
}

/** @returns {Promise<{ sent: boolean, reason: string, count?: number, to?: string }>} */
export async function sendCalendarDateGapsNotice({ now = new Date() } = {}) {
  const gaps = await adminAnnualDateGaps({ now });
  const state = await readState();
  if (!gaps.items.length) {
    if (state.signature) await writeState({ ...state, signature: null, cleared_at: now.toISOString() });
    return { sent: false, reason: 'no_gaps' };
  }
  const signature = gapSignature(gaps.items);
  const changed = state.signature !== signature;
  const lastSent = state.sent_at ? new Date(state.sent_at) : null;
  if (lastSent && dayKey(lastSent) === dayKey(now)) return { sent: false, reason: 'already_sent_today', count: gaps.items.length };
  const reminderDue = !lastSent || now.getTime() - lastSent.getTime() >= REMINDER_DAYS * DAY_MS - 60 * 60 * 1000; // an hour of slack for cron timing
  if (!changed && !reminderDue) return { sent: false, reason: 'unchanged', count: gaps.items.length };

  const to = (process.env.ADMIN_NOTIFY_EMAIL || 'support@localgifts.nl').trim();
  const adminUrl = `${(process.env.ADMIN_APP_URL || 'http://localhost:3000').replace(/\/$/, '')}/lg-admin/calendar-holidays`;
  await sendLgAdminCalendarDateGapsEmail({
    to, items: gaps.items, checkedYears: gaps.checked_years, adminUrl, reminder: !changed,
    idempotencyKey: `calendar-date-gaps/${dayKey(now)}`,
  });
  await writeState({ signature, sent_at: now.toISOString(), count: gaps.items.length });
  return { sent: true, reason: changed ? 'changed' : 'weekly_reminder', count: gaps.items.length, to };
}
