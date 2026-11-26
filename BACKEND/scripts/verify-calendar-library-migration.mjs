// Migration 243 (Gift Calendar occasion library + reminder offsets) on a real Postgres (PGlite), on top of migrations 164 and 195 with the live
// 23-holiday seed: 36 catalogue occasions (21 automatic, 15 optional), two-day pairs folded into one occasion without losing ids, preferences or
// tagged purchases, non-catalogue holidays kept for their followers only, reminder_offsets columns, and every 2026/2027 date of the brief's date
// register computed by lib/holidayRules.js from the migrated rows. Safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-calendar-library-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { computeHolidaySpan } from '../lib/holidayRules.js';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const mig = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;

// What 164 / 195 need from earlier migrations (Supabase's auth.role(), profiles, the purchase tables, set_updated_at).
await db.exec(`
  CREATE SCHEMA auth; CREATE FUNCTION auth.role() RETURNS text AS $$ SELECT 'service_role'::text $$ LANGUAGE sql;
  CREATE FUNCTION set_updated_at() RETURNS trigger AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$ LANGUAGE plpgsql;
  CREATE TABLE profiles (id uuid PRIMARY KEY);
  CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), buyer_profile_id uuid, status text);
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), buyer_profile_id uuid, status text);
  CREATE TABLE lg_cms_content (key text, locale text, value text, updated_at timestamptz);
  INSERT INTO lg_cms_content VALUES ('calendar.add_date', 'en', 'Add an occasion', now()), ('calendar.add_date', 'nl', 'Gelegenheid toevoegen', now());
`);
await db.exec(mig('164_gift_calendar.sql'));
await db.exec(mig('195_gift_calendar_people.sql'));

// The live seed (scripts/seed-gift-calendar-holidays.js, = the 23 rows in production on 26 Nov 2026).
const F = (m, d) => `'fixed_date', ${m}, ${d}, NULL, NULL, NULL`;
const N = (m, wd, n) => `'nth_weekday', ${m}, NULL, ${n}, ${wd}, NULL`;
const E = (o) => `'easter_offset', NULL, NULL, NULL, NULL, ${o}`;
const seed = [
  ['Nieuwjaarsdag', "New Year''s Day", 'NL', true, 10, F(1, 1)], ['Goede Vrijdag', 'Good Friday', 'NL', false, 20, E(-2)],
  ['Eerste Paasdag', 'Easter Sunday', 'NL', true, 21, E(0)], ['Tweede Paasdag', 'Easter Monday', 'NL', false, 22, E(1)],
  ['Koningsdag', "King''s Day", 'NL', true, 30, F(4, 27)], ['Bevrijdingsdag', 'Liberation Day', 'NL', false, 31, F(5, 5)],
  ['Moederdag', "Mother''s Day", 'NL', true, 40, N(5, 0, 2)], ['Hemelvaartsdag', 'Ascension Day', 'NL', false, 41, E(39)],
  ['Eerste Pinksterdag', 'Whit Sunday', 'NL', false, 42, E(49)], ['Tweede Pinksterdag', 'Whit Monday', 'NL', false, 43, E(50)],
  ['Vaderdag', "Father''s Day", 'NL', true, 50, N(6, 0, 3)], ['Prinsjesdag', 'Prinsjesdag (State Opening)', 'NL', false, 60, N(9, 2, 3)],
  ['Sinterklaas', 'Sinterklaas', 'NL', true, 70, F(12, 5)], ['Kerstavond', 'Christmas Eve', 'NL', false, 80, F(12, 24)],
  ['Eerste Kerstdag', 'Christmas Day', 'NL', true, 81, F(12, 25)], ['Tweede Kerstdag', 'Boxing Day', 'NL', false, 82, F(12, 26)],
  ['Oudejaarsavond', "New Year''s Eve", 'NL', false, 90, F(12, 31)], ['Valentijnsdag', "Valentine''s Day", 'GLOBAL', true, 100, F(2, 14)],
  ['Internationale Vrouwendag', "International Women''s Day", 'GLOBAL', false, 101, F(3, 8)], ['Halloween', 'Halloween', 'GLOBAL', false, 102, F(10, 31)],
  ['Black Friday', 'Black Friday', 'GLOBAL', false, 103, N(11, 5, 4)], ['Thanksgiving (VS)', 'Thanksgiving (US)', 'US', false, 110, N(11, 4, 4)],
  ['Onafhankelijkheidsdag (VS)', 'Independence Day (US)', 'US', false, 111, F(7, 4)],
];
for (const [nl, en, cc, def, so, rule] of seed) {
  await db.exec(`INSERT INTO gift_calendar_holidays (name_nl, name_en, country_code, is_default, sort_order, rule_type, rule_month, rule_day, rule_nth, rule_weekday, rule_easter_offset)
    VALUES ('${nl}', '${en}', '${cc}', ${def}, ${so}, ${rule})`);
}
const idOf = async (nl) => (await q('SELECT id FROM gift_calendar_holidays WHERE name_nl = $1', [nl]))[0]?.id;
const before = Object.fromEntries(await Promise.all(['Eerste Kerstdag', 'Tweede Kerstdag', 'Eerste Paasdag', 'Tweede Paasdag', 'Eerste Pinksterdag', 'Tweede Pinksterdag', 'Halloween', 'Valentijnsdag', 'Koningsdag'].map(async (n) => [n, await idOf(n)])));
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((c) => `${c.repeat(8)}-0000-0000-0000-000000000000`);
await db.exec(`INSERT INTO profiles VALUES ('${A}'), ('${B}'), ('${C}'), ('${D}');
  INSERT INTO customer_holiday_preferences (customer_id, holiday_id, enabled) VALUES
    ('${A}', '${before['Tweede Kerstdag']}', true),
    ('${B}', '${before.Halloween}', true),
    ('${C}', '${before['Tweede Paasdag']}', false),
    ('${D}', '${before['Tweede Pinksterdag']}', true), ('${D}', '${before['Eerste Pinksterdag']}', false);
  INSERT INTO calendar_people (id, customer_id, name) VALUES ('${'e'.repeat(8)}-0000-0000-0000-000000000000', '${A}', 'Jaap');
  INSERT INTO customer_personal_dates (customer_id, person_id, name, occasion_date, kind, reminder_timing) VALUES ('${A}', '${'e'.repeat(8)}-0000-0000-0000-000000000000', 'Jaap', '1990-12-05', 'birthday', '3_days');
  INSERT INTO lg_checkout_intents (buyer_profile_id, status, calendar_moment_type, calendar_moment_id, calendar_moment_year) VALUES
    ('${A}', 'paid', 'holiday', '${before['Tweede Kerstdag']}', 2026), ('${A}', 'paid', 'holiday', '${before.Valentijnsdag}', 2027);
  INSERT INTO gift_instances (buyer_profile_id, status, calendar_moment_type, calendar_moment_id, calendar_moment_year) VALUES
    ('${A}', 'delivered', 'holiday', '${before['Tweede Kerstdag']}', 2026), ('${A}', 'delivered', 'holiday', '${before.Valentijnsdag}', 2027);`);

const sql = mig('243_gift_calendar_library_reminders.sql');
await db.exec(sql);
const snapshot = async () => JSON.stringify(await q('SELECT id, library_key, name_nl, name_en, rule_type, duration_days, weekend_shift, is_default, in_catalogue, active, merged_into FROM gift_calendar_holidays ORDER BY id'));
const first = await snapshot();
await db.exec(sql);
{
  const { rows } = await db.query("SELECT locale, value FROM lg_cms_content WHERE key = 'calendar.add_date' ORDER BY locale");
  ok(rows[0].value === 'Add occasion' && rows[1].value === 'Gelegenheid toevoegen', `CMS: EN add_date -> "Add occasion", NL untouched (${JSON.stringify(rows)})`);
}
ok(first === await snapshot(), 'runs twice: same result');

const rows = await q('SELECT * FROM gift_calendar_holidays');
const cat = rows.filter((r) => r.active && r.in_catalogue);
ok(cat.length === 36, `36 catalogue occasions (got ${cat.length})`);
ok(cat.filter((r) => r.is_default).length === 21, '21 automatically visible');
ok(cat.filter((r) => !r.is_default).length === 15, '15 optional');
ok(rows.length === 23 + 22, `14 existing rows reused, only the 22 missing ones inserted (got ${rows.length})`);
const byKey = Object.fromEntries(rows.map((r) => [r.library_key, r]));

ok(byKey.christmas.id === before['Eerste Kerstdag'] && byKey.christmas.name_nl === 'Kerst' && byKey.christmas.name_en === 'Christmas' && byKey.christmas.duration_days === 2, 'Eerste Kerstdag became Kerst (2 days), same id');
ok(byKey.easter.id === before['Eerste Paasdag'] && byKey.easter.name_nl === 'Pasen' && byKey.easter.duration_days === 2, 'Eerste Paasdag became Pasen (2 days), same id');
ok(byKey.pentecost.id === before['Eerste Pinksterdag'] && byKey.pentecost.name_nl === 'Pinksteren' && byKey.pentecost.is_default, 'Eerste Pinksterdag became Pinksteren, now automatic');
for (const [legacy, merged] of [['boxing_day_legacy', 'christmas'], ['easter_monday_legacy', 'easter'], ['whit_monday_legacy', 'pentecost']]) {
  const r = byKey[legacy];
  ok(r && !r.active && !r.in_catalogue && !r.is_default && r.merged_into === byKey[merged].id, `${legacy} kept, inactive, merged into ${merged}`);
}
ok(byKey.boxing_day_legacy.id === before['Tweede Kerstdag'], 'second-day row is not deleted');

const prefs = await q('SELECT customer_id, holiday_id, enabled FROM customer_holiday_preferences');
const pref = (c, h) => prefs.find((p) => p.customer_id === c && p.holiday_id === h);
ok(pref(A, byKey.christmas.id)?.enabled === true, 'switched Tweede Kerstdag on -> follows Kerst');
ok(pref(A, before['Tweede Kerstdag'])?.enabled === true, 'the old preference row is kept');
ok(!pref(C, byKey.easter.id), 'an explicit OFF on Tweede Paasdag is not copied (Pasen stays default-visible)');
ok(pref(D, byKey.pentecost.id)?.enabled === false, 'own choice on the merged occasion wins');
ok(pref(B, before.Halloween)?.enabled === true, 'Halloween follower keeps the preference');
ok(byKey.halloween.active && !byKey.halloween.in_catalogue && !byKey.halloween.is_default, 'Halloween: active, not in catalogue, not default (visible to followers only)');
for (const k of ['prinsjesdag', 'christmas_eve', 'black_friday', 'thanksgiving_us', 'independence_day_us']) ok(byKey[k]?.active && !byKey[k].in_catalogue && !byKey[k].is_default, `${k} hidden for new users`);

const tags = await q(`SELECT 'i' AS t, calendar_moment_id AS id, calendar_moment_year AS y FROM lg_checkout_intents UNION ALL SELECT 'g', calendar_moment_id, calendar_moment_year FROM gift_instances`);
ok(tags.filter((t) => t.id === byKey.christmas.id && t.y === 2026).length === 2, 'intent + Gift tagged to Tweede Kerstdag 2026 now on Kerst 2026');
ok(tags.filter((t) => t.id === before.Valentijnsdag && t.y === 2027).length === 2, 'other tags untouched');
ok((await q('SELECT count(*)::int AS n FROM gift_instances'))[0].n === 2, 'no purchase deleted');

ok(byKey.kings_day.id === before.Koningsdag && byKey.kings_day.weekend_shift === 'sunday_to_saturday', 'Koningsdag Sunday shift');
ok(byKey.cleaners_day.weekend_shift === 'nearest_weekday', 'Schoonmaker weekend shift');

// Reminder offsets
const tryExec = async (s) => { try { await db.exec(s); return true; } catch { return false; } };
const pd = (await q('SELECT id, reminder_offsets, reminder_timing FROM customer_personal_dates'))[0];
ok(pd.reminder_offsets === null && pd.reminder_timing === '3_days', 'existing personal date: offsets NULL, old timing kept');
ok(await tryExec(`UPDATE customer_personal_dates SET reminder_offsets = '{30,7,1}' WHERE id = '${pd.id}'`), 'offsets {30,7,1} accepted');
ok(await tryExec(`UPDATE customer_personal_dates SET reminder_offsets = '{}' WHERE id = '${pd.id}'`), 'empty offsets (no reminder) accepted');
ok(!(await tryExec(`UPDATE customer_personal_dates SET reminder_offsets = '{5}' WHERE id = '${pd.id}'`)), 'offset 5 refused');
ok(await tryExec(`UPDATE customer_holiday_preferences SET reminder_offsets = '{7,1}' WHERE customer_id = '${B}'`), 'holiday preference offsets accepted');
ok(!(await tryExec(`UPDATE customer_holiday_preferences SET reminder_offsets = '{2}' WHERE customer_id = '${B}'`)), 'holiday preference bad offset refused');
ok(!(await tryExec(`UPDATE gift_calendar_holidays SET duration_days = 0 WHERE library_key = 'sinterklaas'`)), 'duration 0 refused');

// The brief's date register (pages 11-12), computed from the migrated rows.
const REGISTER = {
  new_year: ['01-01', '01-01'], valentines_day: ['02-14', '02-14'], chinese_new_year: ['02-17', '02-06'], eid_al_fitr: ['03-20', '03-09'],
  good_friday: ['04-03', '03-26'], easter: ['04-05..04-06', '03-28..03-29'], kings_day: ['04-27', '04-27'], liberation_day: ['05-05', '05-05'],
  mothers_day: ['05-10', '05-09'], ascension_day: ['05-14', '05-06'], pentecost: ['05-24..05-25', '05-16..05-17'], eid_al_adha: ['05-27', '05-16'],
  grandparents_day: ['06-04', '06-04'], fathers_day: ['06-21', '06-20'], friendship_day: ['07-30', '07-30'], animal_day: ['10-04', '10-04'],
  diwali: ['11-08', '10-29'], hanukkah: ['12-04..12-12', '12-24..2028-01-01'], sinterklaas: ['12-05', '12-05'], christmas: ['12-25..12-26', '12-25..12-26'],
  new_years_eve: ['12-31', '12-31'],
  compliment_day: ['03-01', '03-01'], womens_day: ['03-08', '03-08'], passover: ['04-01..04-09', '04-21..04-29'], nursing_day: ['05-12', '05-12'],
  families_day: ['05-15', '05-15'], cleaners_day: ['06-15', '06-15'], keti_koti: ['07-01', '07-01'], neighbours_day: ['09-26', '09-18'],
  older_persons_day: ['10-01', '10-01'], teachers_day: ['10-05', '10-05'], carers_day: ['11-10', '11-10'], saint_martin: ['11-11', '11-11'],
  mens_day: ['11-19', '11-19'], childrens_day: ['11-20', '11-20'], volunteer_day: ['12-07', '12-07'],
};
ok(Object.keys(REGISTER).length === 36 && Object.keys(REGISTER).every((k) => byKey[k]?.in_catalogue), 'register covers the 36 catalogue keys');
for (const [key, years] of Object.entries(REGISTER)) {
  [2026, 2027].forEach((year, i) => {
    const span = computeHolidaySpan(byKey[key], year);
    const fmt = (d) => d.toISOString().slice(0, 10);
    const [s, e] = years[i].split('..');
    const full = (x) => (x.length === 5 ? `${year}-${x}` : x);
    const want = `${full(s)}..${full(e ?? s)}`;
    const got = span ? `${fmt(span.start)}..${fmt(span.end)}` : 'none';
    ok(got === want, `${key} ${year}: want ${want}, got ${got}`);
  });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
