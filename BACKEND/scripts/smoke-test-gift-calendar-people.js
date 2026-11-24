/**
 * Smoke test: Gift Calendar people, occasions, progress and reminders (LocalGifts 1.0 section 9).
 * Uses a temporary customer and the real services/job against the live DB. Email channel is switched off so no real email goes out
 * (the in-app path and its dedup claim are the same code as the email claim).
 *   node scripts/smoke-test-gift-calendar-people.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import * as cal from '../services/giftCalendar.service.js';
import { sendRemindersForCustomer } from '../jobs/lgCalendarReminders.js';
import { todayInTimeZone } from '../lib/calendarDates.js';

const EMAIL = `smoke-cal-${Date.now()}@example.com`;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); };
const iso = (d) => d.toISOString().slice(0, 10);
const plusDays = (n) => { const d = todayInTimeZone(); d.setUTCDate(d.getUTCDate() + n); return d; };
const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e.code || e.message; } };

let customerId;
try {
  const { data: auth, error } = await supabaseAdmin.auth.admin.createUser({ email: EMAIL, password: 'Smoke!Test123', email_confirm: true, user_metadata: { name: 'Smoke Cal' } });
  if (error) throw error;
  customerId = auth.user.id;
  await supabaseAdmin.from('profiles').insert({ id: customerId, name: 'Smoke Cal', email: EMAIL, locale: 'en' });
  await cal.updateReminderSettings(customerId, { remindersEnabled: true, channelEmail: false, channelInApp: true });

  // ── people ──
  const emma = (await cal.createPerson(customerId, { name: 'Emma', relationship: 'friend' })).person;
  check('person created', !!emma?.id && emma.relationship === 'friend');
  const again = await cal.createPerson(customerId, { name: '  emma ', relationship: 'family' });
  check('same name (case/space-insensitive) returns existing person', again.created === false && again.person.id === emma.id);
  const renamed = await cal.updatePerson(customerId, emma.id, { relationship: 'partner' });
  check('person relationship updated', renamed.relationship === 'partner');
  check('empty name rejected', !!(await rejects(() => cal.createPerson(customerId, { name: '   ' }))));

  // ── occasions ──
  const bday = await cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: iso(plusDays(3)), kind: 'birthday', reminderTiming: '3_days' });
  check('birthday created, linked to person', bday.person_id === emma.id && bday.kind === 'birthday' && bday.recurrence === 'yearly');
  const house = await cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: iso(plusDays(20)), kind: 'other', occasionLabel: 'Housewarming', recurrence: 'once' });
  check('one-time custom occasion created', house.recurrence === 'once' && house.occasion_label === 'Housewarming');
  const past = await cal.createPersonalDate(customerId, { name: 'Tom', occasionDate: iso(plusDays(-40)), kind: 'other', occasionLabel: 'Graduation', recurrence: 'once' });
  const plain = await cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: iso(plusDays(7)), kind: 'anniversary' });
  check('new person created inline from an occasion', !!past.person_id && past.person_id !== emma.id);
  check('"other" without a label rejected', !!(await rejects(() => cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: iso(plusDays(5)), kind: 'other' }))));
  check('invalid reminder timing rejected', !!(await rejects(() => cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: iso(plusDays(5)), kind: 'birthday', reminderTiming: '5_years' }))));
  check('foreign person id rejected', !!(await rejects(() => cal.createPersonalDate(customerId, { personId: '00000000-0000-0000-0000-000000000000', occasionDate: iso(plusDays(5)) }))));

  // ── moments ──
  const moments = await cal.listCalendarMoments({ customerId, rangeStart: plusDays(-1), rangeEnd: plusDays(60) });
  const mine = moments.filter((m) => m.type === 'personal_date');
  const mBday = mine.find((m) => m.id === bday.id);
  check('birthday shows with person, kind and days_remaining 3', mBday?.person_name === 'Emma' && mBday.kind === 'birthday' && mBday.days_remaining === 3);
  check('birthday status is needed', mBday?.status === 'needed');
  check('one-time future occasion listed', mine.some((m) => m.id === house.id));
  check('one-time PAST occasion not listed', !mine.some((m) => m.id === past.id));
  check('moment carries reminder_timing', mBday?.reminder_timing === '3_days');

  // ── progress ──
  const progress = await cal.getCalendarProgress(customerId, todayInTimeZone().getUTCFullYear());
  check('progress counts arranged/total', progress.total >= 3 && progress.arranged === 0 && progress.sent === 0, JSON.stringify(progress));

  // ── reminders ──
  const r1 = await sendRemindersForCustomer(customerId);
  check('first sweep sends 2 in-app (3-day override + 7-day default)', r1.inApp === 2, JSON.stringify(r1));
  const r2 = await sendRemindersForCustomer(customerId);
  check('second sweep sends nothing (dedup)', r2.inApp === 0 && r2.email === 0, JSON.stringify(r2));
  const { data: acts } = await supabaseAdmin.from('activities').select('title, channel, metadata').eq('customer_id', customerId).eq('type', 'lg_calendar_reminder');
  check('in-app rows exist with a give_path', (acts ?? []).length === 2 && acts.every((a) => a.channel === 'in_app' && a.metadata?.give_path?.startsWith('/give/')), JSON.stringify(acts));
  check('reminder text names the person', (acts ?? []).some((a) => /Emma's birthday is in 3 days/.test(a.title)), JSON.stringify(acts?.map((a) => a.title)));
  check('20-day occasion not reminded yet', !(acts ?? []).some((a) => /Housewarming/.test(a.title)));
  await cal.updateReminderSettings(customerId, { remindersEnabled: false });
  await supabaseAdmin.from('activities').delete().eq('customer_id', customerId);
  const r3 = await sendRemindersForCustomer(customerId);
  check('reminders disabled sends nothing', r3.inApp === 0);

  // ── edit + delete ──
  const upd = await cal.updatePersonalDate(customerId, plain.id, { reminderTiming: 'same_day' });
  check('occasion reminder timing updated', upd.reminder_timing === 'same_day');
  await cal.deletePerson(customerId, emma.id);
  const { data: left } = await supabaseAdmin.from('customer_personal_dates').select('id').eq('person_id', emma.id);
  check('deleting a person removes their occasions', (left ?? []).length === 0);
  check('other person untouched', ((await cal.listPeople(customerId)).some((p) => p.name === 'Tom')));
} catch (e) {
  fail++;
  console.error('ERROR', e);
} finally {
  if (customerId) {
    await supabaseAdmin.from('activities').delete().eq('customer_id', customerId);
    await supabaseAdmin.from('customer_personal_dates').delete().eq('customer_id', customerId);
    await supabaseAdmin.from('calendar_people').delete().eq('customer_id', customerId);
    await supabaseAdmin.from('customer_gift_reminder_settings').delete().eq('customer_id', customerId);
    await supabaseAdmin.from('profiles').delete().eq('id', customerId);
    await supabaseAdmin.auth.admin.deleteUser(customerId);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
