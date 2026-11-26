/**
 * Gift Calendar v1 (client brief 26 Nov 2026) "Herinner mij": one reminder per moment + offset, deduplicated per moment, offset, occurrence date and
 * channel; "no reminder" sends nothing; the old single reminder_timing / customer default still applies when no offsets are saved (and before
 * migration 243 is applied); a multi-day holiday counts from its first date; an edited date is reminded once for the new date.
 * Run: node --test --experimental-test-module-mocks __tests__/giftCalendar.reminderOffsets.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.LG_FRONTEND_URL = 'https://localgifts.nl';

const db = {};
let moments = [];
let settings = {};
let missingOffsets = false;
const emails = [];
const reset = () => { for (const k of Object.keys(db)) delete db[k]; db.activities = []; moments = []; emails.length = 0; missingOffsets = false; settings = { reminders_enabled: true, reminder_timing: '1_week', channel_email: true, channel_in_app: true }; };

class Q {
  constructor(t) { this.t = t; this.f = []; this.cols = '*'; this.op = 'select'; }
  select(c) { if (this.op === 'select') this.cols = c ?? '*'; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  limit() { return this; }
  delete() { this.op = 'delete'; return this; }
  maybeSingle() { this.one = true; return this; }
  run() {
    if (missingOffsets && /reminder_offsets/.test(this.cols)) return { data: null, error: { message: 'column customer_personal_dates.reminder_offsets does not exist' } };
    const rows = (db[this.t] ?? []).filter((r) => this.f.every((fn) => fn(r)));
    if (this.op === 'delete') { db[this.t] = (db[this.t] ?? []).filter((r) => !rows.includes(r)); return { data: null, error: null }; }
    return { data: this.one ? rows[0] ?? null : rows, error: null };
  }
  then(a, b) { return Promise.resolve(this.run()).then(a, b); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t) } });
mock.module('../services/giftCalendar.service.js', { namedExports: { listCalendarMoments: async () => moments, getReminderSettings: async () => settings } });
mock.module('../services/activity.service.js', {
  namedExports: {
    createActivity: async ({ customerId, title, channel, dedupKey }) => {
      if (db.activities.some((a) => a.dedup_key === dedupKey)) return null; // the unique dedup index
      const row = { id: `act-${db.activities.length + 1}`, customer_id: customerId, title, channel, dedup_key: dedupKey, created_at: new Date().toISOString() };
      db.activities.push(row);
      return row;
    },
  },
});
mock.module('../lib/email.js', { namedExports: { sendLgCalendarReminderEmail: async (m) => { emails.push(m); } } });

const { sendRemindersForCustomer, dueReminders, reminderKeys } = await import('../jobs/lgCalendarReminders.js');

const ME = 'me';
const moment = (o) => ({ type: 'personal_date', id: 'jaap', name_nl: 'Jaap', name_en: 'Jaap', person_name: 'Jaap', kind: 'birthday', year: 2026, date: '2026-12-05', days_remaining: 7, status: 'needed', reminder_timing: null, ...o });

beforeEach(() => {
  reset();
  db.profiles = [{ id: ME, name: 'Sam', email: 'sam@stub.invalid', locale: 'nl' }];
  db.customer_personal_dates = [];
  db.customer_holiday_preferences = [];
});

test('offsets [7, 1]: reminded at 7 days and again at 1 day, each once per channel', async () => {
  db.customer_personal_dates = [{ id: 'jaap', customer_id: ME, reminder_offsets: [7, 1] }];
  moments = [moment({ days_remaining: 7 })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 1, email: 1 });
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 }, 'second run the same day: deduplicated');
  moments = [moment({ days_remaining: 1 })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 1, email: 1 }, 'the 1-day reminder is its own reminder');
  moments = [moment({ days_remaining: 3 })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 }, '3 days is not one of the offsets');
  assert.equal(new Set(db.activities.map((a) => a.dedup_key)).size, 4);
});

test('"Geen herinnering" ([]) sends nothing, even on the default lead time', async () => {
  db.customer_personal_dates = [{ id: 'jaap', customer_id: ME, reminder_offsets: [] }];
  moments = [moment({ days_remaining: 7 })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 });
});

test('no offsets saved: the old single reminder_timing applies, else the customer default', async () => {
  db.customer_personal_dates = [{ id: 'jaap', customer_id: ME, reminder_offsets: null }];
  moments = [moment({ days_remaining: 3, reminder_timing: '3_days' }), moment({ id: 'emma', person_name: 'Emma', days_remaining: 7 })];
  const r = await sendRemindersForCustomer(ME);
  assert.deepEqual(r, { inApp: 2, email: 2 });
});

test('before migration 243 (no reminder_offsets column) the job still runs on the old timing', async () => {
  missingOffsets = true;
  moments = [moment({ days_remaining: 7 })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 1, email: 1 });
});

test('a followed holiday uses its own offsets; a multi-day one counts from its first date', async () => {
  db.customer_holiday_preferences = [{ customer_id: ME, holiday_id: 'kerst', enabled: true, reminder_offsets: [14] }];
  const kerst = { type: 'holiday', id: 'kerst', name_nl: 'Kerst', name_en: 'Christmas', person_name: null, kind: null, year: 2026, date: '2026-12-25', end_date: '2026-12-26', status: 'needed' };
  moments = [{ ...kerst, days_remaining: 14 }];
  const r = await sendRemindersForCustomer(ME);
  assert.deepEqual(r, { inApp: 1, email: 1 });
  assert.equal(db.activities[0].title, 'Kerst is over 14 dagen');
  moments = [{ ...kerst, days_remaining: 7 }];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 }, 'the default 7 days no longer applies');
});

test('only a still-needed moment is reminded; disabled reminders send nothing', async () => {
  moments = [moment({ status: 'arranged' })];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 });
  settings.reminders_enabled = false;
  moments = [moment()];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 });
});

test('editing the date: the new date is reminded once, the old reminder is not repeated', async () => {
  db.customer_personal_dates = [{ id: 'jaap', customer_id: ME, reminder_offsets: [7] }];
  moments = [moment({ date: '2026-12-05', days_remaining: 7 })];
  await sendRemindersForCustomer(ME);
  moments = [moment({ date: '2026-12-12', days_remaining: 7 })]; // moved a week later
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 1, email: 1 });
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 });
});

test('a reminder sent today under the old key format (before this deploy) is not sent again', async () => {
  const m = moment({ days_remaining: 7 });
  const { legacyKey } = reminderKeys(m, 7, 'in_app');
  db.activities.push({ id: 'old', customer_id: ME, dedup_key: legacyKey, created_at: new Date().toISOString() });
  db.activities.push({ id: 'old2', customer_id: ME, dedup_key: reminderKeys(m, 7, 'email').legacyKey, created_at: new Date().toISOString() });
  moments = [m];
  assert.deepEqual(await sendRemindersForCustomer(ME), { inApp: 0, email: 0 });
});

test('dueReminders: one entry per moment, the offset that matches', () => {
  const offsets = new Map([['personal_date:jaap', [30, 7, 1]]]);
  const due = dueReminders([moment({ days_remaining: 30 }), moment({ id: 'x', days_remaining: 30 })], { reminder_timing: '1_week' }, offsets);
  assert.deepEqual(due.map((d) => [d.moment.id, d.lead]), [['jaap', 30]]);
});
