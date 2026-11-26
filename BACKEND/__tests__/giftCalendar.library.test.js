/**
 * Gift Calendar v1 (client brief 26 Nov 2026): the occasion library's date rules (Easter-based, nth weekday, Koningsdag Sunday shift, Schoonmaker
 * weekend shift, multi-day occasions as ONE occurrence incl. cross-year Chanoeka 2027), the library listing, the add-sheet writes with reminder
 * offsets, and their fallback before migration 243 is applied.
 * Run: node --test --experimental-test-module-mocks __tests__/giftCalendar.library.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const db = {};
const writes = [];
let missingOffsets = false; // simulate "migration 243 not applied"
const reset = () => { for (const k of Object.keys(db)) delete db[k]; writes.length = 0; missingOffsets = false; };
const offsetsError = { code: 'PGRST204', message: "Could not find the 'reminder_offsets' column of 'customer_personal_dates' in the schema cache" };

class Q {
  constructor(table) { this.table = table; this.f = []; this.op = 'select'; this.cols = '*'; }
  select(cols) { if (this.op === 'select') this.cols = cols ?? '*'; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  order() { return this; }
  insert(row) { this.op = 'insert'; this.row = row; return this; }
  update(row) { this.op = 'update'; this.row = row; return this; }
  upsert(row) { this.op = 'upsert'; this.row = row; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  run() {
    if (missingOffsets && ((this.row && 'reminder_offsets' in this.row) || /reminder_offsets/.test(this.cols))) return { data: null, error: offsetsError };
    if (this.op !== 'select') {
      writes.push({ table: this.table, op: this.op, row: this.row });
      const data = { id: 'new-id', ...this.row };
      return { data: this.one ? data : [data], error: null };
    }
    const rows = (db[this.table] ?? []).filter((r) => this.f.every((fn) => fn(r)));
    return { data: this.one ? rows[0] ?? null : rows, error: null };
  }
  then(res, rej) { return Promise.resolve(this.run()).then(res, rej); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t) } });

const { computeHolidaySpan, computeHolidayOccurrence, applyWeekendShift } = await import('../lib/holidayRules.js');
const svc = await import('../services/giftCalendar.service.js');
const { normalizeReminderOffsets, legacyTimingForOffsets } = await import('../lib/calendarReminderOffsets.js');

const D = (iso) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d) => d?.toISOString().slice(0, 10) ?? null;
const span = (h, y) => { const s = computeHolidaySpan(h, y); return s ? `${iso(s.start)}..${iso(s.end)}` : null; };

const PASEN = { rule_type: 'easter_offset', rule_easter_offset: 0, duration_days: 2 };
const PINKSTEREN = { rule_type: 'easter_offset', rule_easter_offset: 49, duration_days: 2 };
const KONINGSDAG = { rule_type: 'fixed_date', rule_month: 4, rule_day: 27, weekend_shift: 'sunday_to_saturday' };
const SCHOONMAKER = { rule_type: 'fixed_date', rule_month: 6, rule_day: 15, weekend_shift: 'nearest_weekday' };
const KERST = { rule_type: 'fixed_date', rule_month: 12, rule_day: 25, duration_days: 2 };
const CHANOEKA = { id: 'hanukkah', rule_type: 'explicit_dates', explicit_dates: { 2026: '2026-12-04', 2027: '2027-12-24' }, duration_days: 9 };

beforeEach(reset);

test('Easter-based occasions 2026/2027 (Goede Vrijdag, Pasen 2 days, Hemelvaart, Pinksteren 2 days)', () => {
  assert.equal(iso(computeHolidayOccurrence({ rule_type: 'easter_offset', rule_easter_offset: -2 }, 2026)), '2026-04-03');
  assert.equal(iso(computeHolidayOccurrence({ rule_type: 'easter_offset', rule_easter_offset: -2 }, 2027)), '2027-03-26');
  assert.equal(span(PASEN, 2026), '2026-04-05..2026-04-06');
  assert.equal(span(PASEN, 2027), '2027-03-28..2027-03-29');
  assert.equal(iso(computeHolidayOccurrence({ rule_type: 'easter_offset', rule_easter_offset: 39 }, 2026)), '2026-05-14');
  assert.equal(iso(computeHolidayOccurrence({ rule_type: 'easter_offset', rule_easter_offset: 39 }, 2027)), '2027-05-06');
  assert.equal(span(PINKSTEREN, 2026), '2026-05-24..2026-05-25');
  assert.equal(span(PINKSTEREN, 2027), '2027-05-16..2027-05-17');
});

test('nth weekday: Moederdag (2nd Sunday of May) and Vaderdag (3rd Sunday of June)', () => {
  const moeder = { rule_type: 'nth_weekday', rule_month: 5, rule_weekday: 0, rule_nth: 2 };
  const vader = { rule_type: 'nth_weekday', rule_month: 6, rule_weekday: 0, rule_nth: 3 };
  assert.deepEqual([2026, 2027].map((y) => iso(computeHolidayOccurrence(moeder, y))), ['2026-05-10', '2027-05-09']);
  assert.deepEqual([2026, 2027].map((y) => iso(computeHolidayOccurrence(vader, y))), ['2026-06-21', '2027-06-20']);
});

test('Koningsdag: 27 April, 26 April when the 27th is a Sunday', () => {
  assert.equal(iso(computeHolidayOccurrence(KONINGSDAG, 2026)), '2026-04-27');
  assert.equal(iso(computeHolidayOccurrence(KONINGSDAG, 2027)), '2027-04-27');
  assert.equal(iso(computeHolidayOccurrence(KONINGSDAG, 2025)), '2025-04-26'); // 27 Apr 2025 = Sunday
  assert.equal(iso(computeHolidayOccurrence(KONINGSDAG, 2031)), '2031-04-26'); // 27 Apr 2031 = Sunday
  assert.equal(iso(computeHolidayOccurrence({ ...KONINGSDAG, weekend_shift: undefined }, 2025)), '2025-04-27', 'no shift without the rule');
});

test('Dag van de Schoonmaker: 15 June, Saturday -> Friday, Sunday -> Monday', () => {
  assert.equal(iso(computeHolidayOccurrence(SCHOONMAKER, 2026)), '2026-06-15'); // Monday
  assert.equal(iso(computeHolidayOccurrence(SCHOONMAKER, 2027)), '2027-06-15'); // Tuesday
  assert.equal(iso(computeHolidayOccurrence(SCHOONMAKER, 2024)), '2024-06-14'); // Saturday -> Friday
  assert.equal(iso(computeHolidayOccurrence(SCHOONMAKER, 2025)), '2025-06-16'); // Sunday -> Monday
  assert.equal(iso(applyWeekendShift(D('2025-06-16'), 'nearest_weekday')), '2025-06-16');
});

test('multi-day: Kerst 25-26 Dec, Chanoeka 2026 and the cross-year Chanoeka 2027 as one span', () => {
  assert.equal(span(KERST, 2026), '2026-12-25..2026-12-26');
  assert.equal(span(CHANOEKA, 2026), '2026-12-04..2026-12-12');
  assert.equal(span(CHANOEKA, 2027), '2027-12-24..2028-01-01');
  assert.equal(span(CHANOEKA, 2028), null, 'a year without a register date has no occurrence (no guess)');
  assert.equal(span({ rule_type: 'fixed_date', rule_month: 12, rule_day: 5 }, 2026), '2026-12-05..2026-12-05', 'one-day default');
});

test('cross-year Chanoeka 2027 is ONE occurrence: December 2027 and January 2028 both return the 2027 occurrence, never a second one', () => {
  const dec = svc.holidayOccurrencesInRange(CHANOEKA, D('2027-12-01'), D('2027-12-31'));
  const jan = svc.holidayOccurrencesInRange(CHANOEKA, D('2028-01-01'), D('2028-01-31'));
  assert.equal(dec.length, 1);
  assert.equal(jan.length, 1);
  assert.equal(jan[0].year, 2027);
  assert.equal(iso(jan[0].occurrence), '2027-12-24');
  assert.equal(iso(jan[0].end), '2028-01-01');
  assert.equal(svc.holidayOccurrencesInRange(CHANOEKA, D('2027-01-01'), D('2027-01-31')).length, 0, 'Chanoeka 2026 ended on 12 Dec');
  assert.equal(svc.holidayOccurrencesInRange(KERST, D('2026-12-26'), D('2026-12-31')).length, 1, 'still shown on its second day');
  const year = svc.holidayOccurrencesInRange(CHANOEKA, D('2027-01-01'), D('2028-12-31'));
  assert.deepEqual(year.map((o) => o.year), [2027]);
});

test('upcoming: the next occurrence carries its end date', () => {
  const next = svc.nextHolidayOccurrence(KERST, D('2026-11-26'));
  assert.equal(iso(next.occurrence), '2026-12-25');
  assert.equal(iso(next.end), '2026-12-26');
});

test('the month listing returns end_date and keeps one occurrence per moment', async () => {
  db.gift_calendar_holidays = [{ ...CHANOEKA, active: true, is_default: true, name_nl: 'Chanoeka', name_en: 'Hanukkah' }];
  const moments = await svc.listCalendarMoments({ customerId: null, rangeStart: D('2028-01-01'), rangeEnd: D('2028-01-31') });
  const h = moments.filter((m) => m.id === 'hanukkah');
  assert.equal(h.length, 1);
  assert.equal(h[0].date, '2027-12-24');
  assert.equal(h[0].end_date, '2028-01-01');
  assert.equal(h[0].year, 2027);
  assert.equal(h[0].scope, 'annual');
});

test('library: catalogue + followed hidden holidays only; next date, offsets and follow state per customer', async () => {
  db.gift_calendar_holidays = [
    { id: 'kerst', active: true, is_default: true, in_catalogue: true, name_nl: 'Kerst', name_en: 'Christmas', ...KERST },
    { id: 'pesach', active: true, is_default: false, in_catalogue: true, name_nl: 'Pesach', name_en: 'Passover', rule_type: 'explicit_dates', explicit_dates: { 2027: '2027-04-21' }, duration_days: 9 },
    { id: 'halloween', active: true, is_default: false, in_catalogue: false, name_nl: 'Halloween', name_en: 'Halloween', rule_type: 'fixed_date', rule_month: 10, rule_day: 31 },
    { id: 'blackfriday', active: true, is_default: false, in_catalogue: false, name_nl: 'Black Friday', name_en: 'Black Friday', rule_type: 'nth_weekday', rule_month: 11, rule_weekday: 5, rule_nth: 4 },
  ];
  db.customer_holiday_preferences = [
    { customer_id: 'me', holiday_id: 'halloween', enabled: true, reminder_offsets: null },
    { customer_id: 'me', holiday_id: 'kerst', enabled: true, reminder_offsets: [7, 1] },
  ];
  const list = await svc.listHolidaysWithPreferences('me');
  assert.deepEqual(list.map((h) => h.id), ['kerst', 'pesach', 'halloween'], 'Black Friday (not followed, not in catalogue) hidden');
  const kerst = list.find((h) => h.id === 'kerst');
  assert.equal(kerst.followed, true);
  assert.deepEqual(kerst.reminder_offsets, [7, 1]);
  assert.equal(kerst.duration_days, 2);
  assert.match(kerst.next_date, /^\d{4}-12-25$/);
  assert.match(kerst.end_date, /^\d{4}-12-26$/);
  const pesach = list.find((h) => h.id === 'pesach');
  assert.equal(pesach.enabled, false);
  assert.equal(pesach.is_default, false);
  const guest = await svc.listHolidaysWithPreferences('someone-else');
  assert.deepEqual(guest.map((h) => h.id), ['kerst', 'pesach'], 'another customer does not see Halloween');
});

test('library before migration 243: every active holiday shown, prefs read without offsets', async () => {
  missingOffsets = true;
  db.gift_calendar_holidays = [{ id: 'sint', active: true, is_default: true, name_nl: 'Sinterklaas', name_en: 'Sinterklaas', rule_type: 'fixed_date', rule_month: 12, rule_day: 5 }];
  db.customer_holiday_preferences = [{ customer_id: 'me', holiday_id: 'sint', enabled: false }];
  const list = await svc.listHolidaysWithPreferences('me');
  assert.equal(list.length, 1);
  assert.equal(list[0].enabled, false);
  assert.equal(list[0].reminder_offsets, null);
  assert.equal(list[0].duration_days, 1);
});

test('reminder offsets: validated, unique, largest first; [] = none; legacy timing kept in step', () => {
  assert.deepEqual(normalizeReminderOffsets([1, 7, 7, 30]), [30, 7, 1]);
  assert.deepEqual(normalizeReminderOffsets([]), []);
  assert.equal(normalizeReminderOffsets(undefined), undefined);
  assert.throws(() => normalizeReminderOffsets([5]), (e) => e.code === 'invalid_reminder_offsets' && e.status === 400);
  assert.throws(() => normalizeReminderOffsets('7'), (e) => e.code === 'invalid_reminder_offsets');
  assert.equal(legacyTimingForOffsets([30, 7, 1]), '1_month');
  assert.equal(legacyTimingForOffsets([7, 1]), '1_week');
  assert.equal(legacyTimingForOffsets([0]), 'same_day');
  assert.equal(legacyTimingForOffsets([1]), '3_days', '1 day has no old timing: the nearest earlier one');
  assert.equal(legacyTimingForOffsets([]), null);
});

test('create a personal occasion with offsets: both columns written', async () => {
  db.calendar_people = [{ id: 'p1', customer_id: 'me', name: 'Jaap', relationship: 'friend' }];
  await svc.createPersonalDate('me', { personId: 'p1', occasionDate: '1990-12-05', kind: 'birthday', reminderOffsets: [1, 7] });
  const w = writes.find((x) => x.table === 'customer_personal_dates');
  assert.deepEqual(w.row.reminder_offsets, [7, 1]);
  assert.equal(w.row.reminder_timing, '1_week');
  assert.equal(w.row.person_id, 'p1');
});

test('before migration 243 the occasion is still saved (retried without reminder_offsets, old timing set)', async () => {
  missingOffsets = true;
  db.calendar_people = [{ id: 'p1', customer_id: 'me', name: 'Jaap', relationship: null }];
  const saved = await svc.createPersonalDate('me', { personId: 'p1', occasionDate: '1990-12-05', kind: 'birthday', reminderOffsets: [30, 7] });
  assert.ok(saved);
  const w = writes.find((x) => x.table === 'customer_personal_dates');
  assert.ok(!('reminder_offsets' in w.row));
  assert.equal(w.row.reminder_timing, '1_month');
});

test('a custom annual occasion has no person, is named by its label', async () => {
  await svc.createPersonalDate('me', { scope: 'annual', occasionLabel: ' Clubjubileum ', occasionDate: '2026-03-14', recurrence: 'yearly', reminderOffsets: [] });
  const w = writes.find((x) => x.table === 'customer_personal_dates');
  assert.equal(w.row.person_id, null);
  assert.equal(w.row.name, 'Clubjubileum');
  assert.equal(w.row.kind, 'other');
  assert.deepEqual(w.row.reminder_offsets, []);
  await assert.rejects(() => svc.createPersonalDate('me', { scope: 'annual', occasionDate: '2026-03-14' }), (e) => e.code === 'occasion_label_required');
});

test('editing keeps what was not sent; sending offsets replaces them', async () => {
  await svc.updatePersonalDate('me', 'd1', { occasionDate: '1990-12-06' });
  assert.ok(!('reminder_offsets' in writes[0].row), 'offsets untouched when not sent');
  await svc.updatePersonalDate('me', 'd1', { reminderOffsets: [14] });
  assert.deepEqual(writes[1].row.reminder_offsets, [14]);
  assert.equal(writes[1].row.reminder_timing, '2_weeks');
});

test('following an annual occasion stores its offsets; before 243 the follow still works', async () => {
  await svc.setHolidayPreference('me', 'kerst', true, [7, 1]);
  assert.deepEqual(writes[0].row.reminder_offsets, [7, 1]);
  assert.equal(writes[0].row.enabled, true);
  await svc.setHolidayPreference('me', 'kerst', false);
  assert.ok(!('reminder_offsets' in writes[1].row), 'a plain toggle keeps the saved offsets');
  missingOffsets = true;
  await svc.setHolidayPreference('me', 'kerst', true, [7]);
  assert.equal(writes[2].row.enabled, true);
  assert.ok(!('reminder_offsets' in writes[2].row));
});
