/**
 * Migration 272: the Home seasonal carousel follows moving holidays (Gift Calendar rules) and a year schedule.
 * Holiday windows (Mother's Day / Easter / lunar dates, New Year crossing), priority with fallback to the next running row that has
 * Gifts, Admin validation and schedule info, and the fallback before migration 272 is applied.
 *   node --test --experimental-test-module-mocks __tests__/homeCarousels.holidays.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
const eligibleIds = new Set();
let before272 = false; // simulate the database before migration 272 (holiday columns missing)

const client = {
  ...db.client,
  from: (t) => {
    const q = db.client.from(t);
    if (t !== 'home_carousels') return q;
    const select = q.select.bind(q);
    q.select = (cols, opts) => {
      if (before272 && /holiday_key|lead_days|trail_days/.test(String(cols ?? ''))) {
        q.then = (resolve) => resolve({ data: null, error: { code: '42703', message: 'column home_carousels.holiday_key does not exist' } });
        q.maybeSingle = () => q; q.single = () => q; q.order = () => q; q.eq = () => q; q.limit = () => q;
        return q;
      }
      return select(cols, opts);
    };
    return q;
  },
};
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: client });
mock.module(path.resolve(here, '../services/lg.public.service.js'), {
  namedExports: {
    listDiscoverableGiftsByIds: async (ids) => ids.filter((id) => eligibleIds.has(id)).map((id) => ({ id, title_nl: `Gift ${id}` })),
  },
});
const svc = await import('../services/lg.homeCarousels.service.js');

const G = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (iso) => new Date(iso);

const HOLIDAYS = [
  { library_key: 'mothers_day', name_nl: 'Moederdag', name_en: "Mother's Day", rule_type: 'nth_weekday', rule_month: 5, rule_nth: 2, rule_weekday: 0, duration_days: 1, active: true, in_catalogue: true, sort_order: 75 },
  { library_key: 'easter', name_nl: 'Pasen', name_en: 'Easter', rule_type: 'easter_offset', rule_easter_offset: 0, duration_days: 2, active: true, in_catalogue: true, sort_order: 51 },
  { library_key: 'sinterklaas', name_nl: 'Sinterklaas', name_en: 'Sinterklaas', rule_type: 'fixed_date', rule_month: 12, rule_day: 5, duration_days: 1, active: true, in_catalogue: true, sort_order: 200 },
  { library_key: 'new_year', name_nl: 'Nieuwjaarsdag', name_en: "New Year's Day", rule_type: 'fixed_date', rule_month: 1, rule_day: 1, duration_days: 1, active: true, in_catalogue: true, sort_order: 1 },
  { library_key: 'eid_al_fitr', name_nl: 'Suikerfeest', name_en: 'Eid al-Fitr', rule_type: 'explicit_dates', explicit_dates: { 2026: '2026-03-20', 2027: '2027-03-10' }, duration_days: 1, active: true, in_catalogue: true, sort_order: 40 },
  { library_key: 'halloween', name_nl: 'Halloween', name_en: 'Halloween', rule_type: 'fixed_date', rule_month: 10, rule_day: 31, duration_days: 1, active: false, in_catalogue: false, sort_order: 300 },
];
const row = (o) => ({ subtitle_nl: null, subtitle_en: null, see_all_href: '/discover', background_image_url: null, starts_md: null, ends_md: null, holiday_key: null, lead_days: 21, trail_days: 0, active: true, created_at: '2026-12-01', ...o });

function seed() {
  db.reset();
  eligibleIds.clear();
  before272 = false;
  db.seed('gift_calendar_holidays', HOLIDAYS);
  db.seed('home_carousels', [
    row({ id: 'c-ever', kind: 'evergreen', key: 'blij', title_nl: 'Blij', title_en: 'Happy', lead_days: 21, display_order: 100 }),
    row({ id: 'c-kerst', kind: 'seasonal', key: 'kerst', title_nl: 'Kerst', title_en: 'Christmas', starts_md: '11-15', ends_md: '12-26', display_order: 10 }),
    row({ id: 'c-sint', kind: 'seasonal', key: 'sinterklaas', title_nl: 'Sint', title_en: 'Sint', holiday_key: 'sinterklaas', display_order: 5 }),
    row({ id: 'c-moeder', kind: 'seasonal', key: 'moederdag', title_nl: 'Moederdag', title_en: "Mother's Day", holiday_key: 'mothers_day', display_order: 50 }),
    row({ id: 'c-pasen', kind: 'seasonal', key: 'pasen', title_nl: 'Pasen', title_en: 'Easter', holiday_key: 'easter', lead_days: 14, display_order: 40 }),
  ]);
  db.seed('gifts', [1, 2, 3, 4].map((n) => ({ id: G(n), status: 'published' })));
  db.seed('home_carousel_gifts', [
    { carousel_id: 'c-kerst', gift_id: G(1), sort_order: 10 },
    { carousel_id: 'c-moeder', gift_id: G(2), sort_order: 10 },
    { carousel_id: 'c-pasen', gift_id: G(3), sort_order: 10 },
    { carousel_id: 'c-ever', gift_id: G(4), sort_order: 10 },
  ]);
  for (const n of [1, 2, 3, 4]) eligibleIds.add(G(n));
}

const H = Object.fromEntries(HOLIDAYS.map((h) => [h.library_key, h]));

// ─── Holiday windows (pure) ───────────────────────────────────────────────────

test("Mother's Day moves with the calendar: 2nd Sunday of May, shown 21 days before (Amsterdam date)", () => {
  const r = { lead_days: 21, trail_days: 0 };
  // 2027: 9 May -> window 18 Apr .. 9 May
  assert.deepEqual(svc.holidayWindowAt(r, H.mothers_day, at('2027-04-18T00:30:00+02:00')), { start: '2027-04-18', end: '2027-05-09', holiday_date: '2027-05-09' });
  assert.equal(svc.holidayWindowAt(r, H.mothers_day, at('2027-04-17T23:30:00+02:00')), null);
  assert.ok(svc.holidayWindowAt(r, H.mothers_day, at('2027-05-09T23:30:00+02:00')));
  assert.equal(svc.holidayWindowAt(r, H.mothers_day, at('2027-05-10T00:30:00+02:00')), null);
  // 2028: 14 May -> window starts 23 Apr (a fixed MM-DD window could not follow this)
  assert.equal(svc.holidayWindowAt(r, H.mothers_day, at('2028-04-22T12:00:00+02:00')), null);
  assert.equal(svc.holidayWindowAt(r, H.mothers_day, at('2028-04-23T12:00:00+02:00')).holiday_date, '2028-05-14');
});

test('Easter spans its two days; lead and trail days are applied around the whole span', () => {
  // Easter 2027 = 28 March (Pasen 28-29 March); lead 14 -> 14 March, trail 1 -> 30 March
  const r = { lead_days: 14, trail_days: 1 };
  assert.deepEqual(svc.holidayWindowAt(r, H.easter, at('2027-03-14T12:00:00+01:00')), { start: '2027-03-14', end: '2027-03-30', holiday_date: '2027-03-28' });
  assert.ok(svc.holidayWindowAt(r, H.easter, at('2027-03-30T12:00:00+02:00')));
  assert.equal(svc.holidayWindowAt(r, H.easter, at('2027-03-31T12:00:00+02:00')), null);
  // Easter 2028 = 16 April
  assert.equal(svc.holidayWindowAt(r, H.easter, at('2028-04-02T12:00:00+02:00')).holiday_date, '2028-04-16');
});

test('a window crosses New Year; a lunar holiday without a known date for that year is simply not shown', () => {
  assert.equal(svc.holidayWindowAt({ lead_days: 10, trail_days: 0 }, H.new_year, at('2026-12-25T12:00:00+01:00')).holiday_date, '2027-01-01');
  assert.ok(svc.holidayWindowAt({ lead_days: 14, trail_days: 2 }, H.eid_al_fitr, at('2027-03-01T12:00:00+01:00')));
  assert.equal(svc.holidayWindowAt({ lead_days: 14, trail_days: 2 }, H.eid_al_fitr, at('2028-02-20T12:00:00+01:00')), null);
  assert.equal(svc.nextHolidayWindow({ lead_days: 14, trail_days: 2 }, H.eid_al_fitr, at('2027-06-01T12:00:00+02:00')), null);
  assert.equal(svc.holidayWindowAt({ lead_days: 14 }, undefined, at('2027-03-01T12:00:00+01:00')), null);
});

// ─── Home (public) ────────────────────────────────────────────────────────────

test("Home shows Mother's Day in its window and Easter in its own, without anyone changing a date", async () => {
  seed();
  assert.equal((await svc.getHomeCarousels({ now: at('2027-05-01T12:00:00+02:00') })).seasonal.key, 'moederdag');
  assert.equal((await svc.getHomeCarousels({ now: at('2027-03-20T12:00:00+01:00') })).seasonal.key, 'pasen');
  const quiet = await svc.getHomeCarousels({ now: at('2027-07-15T12:00:00+02:00') });
  assert.equal(quiet.seasonal, null);
  assert.equal(quiet.evergreen.key, 'blij');
});

test('a running row without Gifts gives way to the next running row (Sinterklaas empty -> Christmas)', async () => {
  seed();
  const home = await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') });
  assert.equal(home.seasonal.key, 'kerst');
});

test('with Gifts, the higher-priority row wins its overlap; after its day the next one takes over', async () => {
  seed();
  db.seed('home_carousel_gifts', [{ carousel_id: 'c-sint', gift_id: G(1), sort_order: 10 }]);
  assert.equal((await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') })).seasonal.key, 'sinterklaas');
  assert.equal((await svc.getHomeCarousels({ now: at('2026-12-06T12:00:00+01:00') })).seasonal.key, 'kerst');
});

test('an inactive holiday row is never shown', async () => {
  seed();
  db.rows('home_carousels').find((r) => r.id === 'c-moeder').active = false;
  assert.equal((await svc.getHomeCarousels({ now: at('2027-05-01T12:00:00+02:00') })).seasonal, null);
});

test('before migration 272: fixed windows keep working and Home does not break', async () => {
  seed();
  before272 = true;
  const home = await svc.getHomeCarousels({ now: at('2026-12-01T12:00:00+01:00') });
  assert.equal(home.seasonal.key, 'kerst');
  assert.equal(home.evergreen.key, 'blij');
});

// ─── Admin ────────────────────────────────────────────────────────────────────

test('validation: a seasonal row takes a holiday OR a fixed window; lead / trail days in range; evergreen takes neither', () => {
  const base = { kind: 'seasonal', key: 'vaderdag', title_nl: 'Vaderdag', title_en: "Father's Day" };
  const ok = svc.validateHomeCarousel({ ...base, holiday_key: 'fathers_day', lead_days: 14, trail_days: 1 });
  assert.deepEqual([ok.value.holiday_key, ok.value.starts_md, ok.value.ends_md, ok.value.lead_days, ok.value.trail_days], ['fathers_day', null, null, 14, 1]);
  assert.equal(svc.validateHomeCarousel({ ...base }).errors.starts_md, 'required');
  assert.equal(svc.validateHomeCarousel({ ...base, holiday_key: 'fathers_day', lead_days: 121 }).errors.lead_days, 'invalid_days');
  assert.equal(svc.validateHomeCarousel({ ...base, holiday_key: 'fathers_day', trail_days: -1 }).errors.trail_days, 'invalid_days');
  assert.equal(svc.validateHomeCarousel({ ...base, holiday_key: 'Bad Key!' }).errors.holiday_key, 'invalid_holiday');
  assert.equal(svc.validateHomeCarousel({ kind: 'evergreen', key: 'x2', title_nl: 'a', title_en: 'b', holiday_key: 'easter' }).errors.holiday_key, 'not_for_evergreen');
  // switching an existing holiday row to a fixed window clears the holiday, and back
  const existing = { kind: 'seasonal', key: 'pasen', holiday_key: 'easter', starts_md: null, ends_md: null };
  const toFixed = svc.validateHomeCarousel({ holiday_key: null, starts_md: '03-20', ends_md: '04-10' }, { existing });
  assert.deepEqual([toFixed.value.holiday_key, toFixed.value.starts_md, toFixed.value.ends_md], [null, '03-20', '04-10']);
  const leadOnly = svc.validateHomeCarousel({ lead_days: 7 }, { existing });
  assert.deepEqual(leadOnly.value, { lead_days: 7 });
});

test('Admin create refuses an unknown holiday; a known one is saved with its schedule', async () => {
  seed();
  await assert.rejects(
    svc.adminCreateHomeCarousel({ kind: 'seasonal', key: 'nope', title_nl: 'a', title_en: 'b', holiday_key: 'no_such_day' }),
    (e) => e.status === 400 && e.fields?.holiday_key === 'unknown_holiday' || /highlighted/.test(e.message),
  );
  const created = await svc.adminCreateHomeCarousel({ kind: 'seasonal', key: 'suikerfeest', title_nl: 'Suikerfeest', title_en: 'Eid', holiday_key: 'eid_al_fitr', lead_days: 14, trail_days: 2 });
  assert.equal(created.holiday_key, 'eid_al_fitr');
  assert.equal(db.rows('home_carousels').find((r) => r.key === 'suikerfeest').lead_days, 14);
});

test('Admin create with a holiday before migration 272 answers 503 (not a broken insert)', async () => {
  seed();
  before272 = true;
  await assert.rejects(
    svc.adminCreateHomeCarousel({ kind: 'seasonal', key: 'vaderdag', title_nl: 'a', title_en: 'b', holiday_key: 'fathers_day' }),
    (e) => e.status === 503,
  );
});

test("Admin list: each holiday row shows its next window, the row Home shows now, and the picker's holidays", async () => {
  seed();
  const list = await svc.adminListHomeCarousels(at('2027-04-25T12:00:00+02:00'));
  assert.equal(list.holidays_supported, true);
  const moeder = list.carousels.find((c) => c.key === 'moederdag');
  assert.equal(moeder.is_current, true);
  assert.deepEqual(moeder.schedule.window, { start: '2027-04-18', end: '2027-05-09', holiday_date: '2027-05-09' });
  assert.equal(moeder.schedule.holiday_name.nl, 'Moederdag');
  const pasen = list.carousels.find((c) => c.key === 'pasen');
  assert.equal(pasen.is_current, false);
  assert.equal(pasen.schedule.window.holiday_date, '2028-04-16');
  assert.equal(list.carousels.find((c) => c.key === 'kerst').schedule.type, 'fixed');
  const keys = list.holiday_options.map((h) => h.key);
  assert.ok(keys.includes('mothers_day') && !keys.includes('halloween'));
  assert.equal(list.holiday_options.find((h) => h.key === 'mothers_day').next_date, '2027-05-09');
});
