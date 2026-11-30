/**
 * LG.pdf point 4 (30 Nov 2026), owner decision: daily Admin email when yearly Gift Calendar dates are missing. Sent to ADMIN_NOTIFY_EMAIL
 * (default support@localgifts.nl), only when the list changed or once every 7 days while it persists, never twice a day, never when complete.
 * Run: node --test --experimental-test-module-mocks __tests__/calendarDateGapsNotice.30nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails } from './helpers/voucherHarness.js';

const { sendCalendarDateGapsNotice, NOTICE_KEY } = await import('../jobs/lgCalendarDateGapsNotice.js');

const EID = { id: 'eid', name_nl: 'Suikerfeest', name_en: 'Eid al-Fitr', rule_type: 'explicit_dates', explicit_dates: { 2027: '2027-03-09' }, active: true, in_catalogue: true };
const DIWALI = { id: 'diwali', name_nl: 'Diwali', name_en: 'Diwali', rule_type: 'explicit_dates', explicit_dates: { 2027: '2027-10-29' }, active: true, in_catalogue: true };
const XMAS = { id: 'xmas', name_nl: 'Kerst', name_en: 'Christmas', rule_type: 'fixed_date', rule_month: 12, rule_day: 25, active: true, in_catalogue: true };
const at = (iso) => new Date(iso);
const seed = (...rows) => db.seed('gift_calendar_holidays', rows.map((r) => structuredClone(r)));

beforeEach(() => {
  db.reset();
  emails.length = 0;
  delete process.env.ADMIN_NOTIFY_EMAIL;
  process.env.ADMIN_APP_URL = 'https://admin.example.test';
});

test('no gaps: no email', async () => {
  seed(XMAS, EID);
  const r = await sendCalendarDateGapsNotice({ now: at('2027-03-01T07:00:00Z') }); // before 1 September: only 2027, which is set
  assert.equal(r.sent, false);
  assert.equal(emails.length, 0);
});

test('first gap list: one email to support@localgifts.nl, in Dutch, with the occasions and the Admin link; not again that day', async () => {
  seed(XMAS, EID, DIWALI);
  const r = await sendCalendarDateGapsNotice({ now: at('2027-09-01T07:00:00Z') });
  assert.equal(r.sent, true);
  assert.equal(r.reason, 'changed');
  assert.equal(emails.length, 1);
  const { name, args } = emails[0];
  assert.equal(name, 'sendLgAdminCalendarDateGapsEmail');
  assert.equal(args.to, 'support@localgifts.nl');
  assert.deepEqual(args.items.map((i) => i.id).sort(), ['diwali', 'eid']);
  assert.deepEqual(args.checkedYears, [2027, 2028]);
  assert.equal(args.adminUrl, 'https://admin.example.test/lg-admin/calendar-holidays');
  assert.equal(args.reminder, false);
  assert.ok(db.rows('site_settings').find((r) => r.key === NOTICE_KEY).value.signature);

  const again = await sendCalendarDateGapsNotice({ now: at('2027-09-01T20:00:00Z') });
  assert.equal(again.sent, false);
  assert.equal(emails.length, 1);
});

test('unchanged list: nothing for 6 days, a reminder on day 7; a changed list is sent the next day; ADMIN_NOTIFY_EMAIL wins', async () => {
  seed(EID, DIWALI);
  await sendCalendarDateGapsNotice({ now: at('2027-09-01T07:00:00Z') });
  for (let d = 2; d <= 7; d += 1) {
    const r = await sendCalendarDateGapsNotice({ now: at(`2027-09-0${d}T07:00:00Z`) });
    assert.equal(r.sent, false, `day ${d}`);
  }
  assert.equal(emails.length, 1);
  const weekly = await sendCalendarDateGapsNotice({ now: at('2027-09-08T07:00:00Z') });
  assert.equal(weekly.reason, 'weekly_reminder');
  assert.equal(emails.at(-1).args.reminder, true);

  // Admin enters Diwali 2028: the list changes -> sent the next day
  db.rows('gift_calendar_holidays').find((h) => h.id === 'diwali').explicit_dates = { 2027: '2027-10-29', 2028: '2028-10-17' };
  process.env.ADMIN_NOTIFY_EMAIL = 'ops@example.test';
  const changed = await sendCalendarDateGapsNotice({ now: at('2027-09-09T07:00:00Z') });
  assert.equal(changed.reason, 'changed');
  assert.equal(emails.at(-1).args.to, 'ops@example.test');
  assert.deepEqual(emails.at(-1).args.items.map((i) => i.id), ['eid']);

  // all dates entered: no more email, the stored list is cleared
  db.rows('gift_calendar_holidays').find((h) => h.id === 'eid').explicit_dates = { 2027: '2027-03-09', 2028: '2028-02-26' };
  const done = await sendCalendarDateGapsNotice({ now: at('2027-09-10T07:00:00Z') });
  assert.equal(done.reason, 'no_gaps');
  assert.equal(emails.length, 3);
  assert.equal(db.rows('site_settings').find((r) => r.key === NOTICE_KEY).value.signature, null);
});

test('a failed send is not recorded, so the next run retries', async () => {
  seed(EID);
  emails.failNext = 'sendLgAdminCalendarDateGapsEmail';
  await assert.rejects(sendCalendarDateGapsNotice({ now: at('2027-09-01T07:00:00Z') }));
  assert.equal(db.rows('site_settings').length, 0);
  const r = await sendCalendarDateGapsNotice({ now: at('2027-09-01T08:00:00Z') });
  assert.equal(r.sent, true);
});
