// Migration 244 (remove Prinsjesdag, Halloween and Onafhankelijkheidsdag (VS) completely) on a real Postgres (PGlite), on top of 164, 195 and
// 243 with the live 23-holiday seed. Followers, a merged_into pointer, tagged checkout intents / Gifts and reminder activities that reference the
// three are cleaned first; then the rows are gone. Everything else stays. Safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-remove-holidays-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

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
  CREATE TABLE activities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid, dedup_key text UNIQUE);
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
await db.exec(mig('243_gift_calendar_library_reminders.sql'));
const id = async (k) => (await q('SELECT id FROM gift_calendar_holidays WHERE library_key = $1', [k]))[0]?.id;
const H = await id('halloween'); const P = await id('prinsjesdag'); const US = await id('independence_day_us');
const KERST = await id('christmas'); const VAL = await id('valentines_day'); const BF = await id('black_friday');
ok(H && P && US, 'the three exist after 243');
const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-0000-0000-000000000000`);
await db.exec(`INSERT INTO profiles VALUES ('${A}'), ('${B}');
  INSERT INTO customer_holiday_preferences (customer_id, holiday_id, enabled) VALUES ('${A}', '${H}', true), ('${B}', '${US}', true), ('${A}', '${KERST}', false), ('${B}', '${BF}', true);
  UPDATE gift_calendar_holidays SET merged_into = '${P}' WHERE library_key = 'christmas_eve';
  INSERT INTO lg_checkout_intents (buyer_profile_id, status, calendar_moment_type, calendar_moment_id, calendar_moment_year) VALUES
    ('${A}', 'paid', 'holiday', '${H}', 2026), ('${A}', 'paid', 'holiday', '${VAL}', 2027);
  INSERT INTO gift_instances (buyer_profile_id, status, calendar_moment_type, calendar_moment_id, calendar_moment_year) VALUES
    ('${A}', 'delivered', 'holiday', '${P}', 2026), ('${A}', 'delivered', 'holiday', '${VAL}', 2027);
  INSERT INTO activities (customer_id, dedup_key) VALUES
    ('${A}', 'cal-reminder:holiday:${H}:2026:7:2026-10-31:in_app'), ('${A}', 'cal-reminder:holiday:${KERST}:2026:7:2026-12-25:in_app'), ('${A}', 'other:${H}');`);
const total = (await q('SELECT count(*)::int AS n FROM gift_calendar_holidays'))[0].n;

const sql = mig('244_remove_three_holidays.sql');
await db.exec(sql);
const snap = async () => JSON.stringify(await q('SELECT id, library_key, merged_into FROM gift_calendar_holidays ORDER BY id'));
const first = await snap();
await db.exec(sql);
ok(first === await snap(), 'runs twice: same result');

const rows = await q('SELECT library_key, name_nl, name_en FROM gift_calendar_holidays');
ok(rows.length === total - 3, `exactly three rows deleted (${total} -> ${rows.length})`);
ok(!rows.some((r) => ['prinsjesdag', 'halloween', 'independence_day_us'].includes(r.library_key) || /prinsjes|halloween|onafhankelijk|independence/i.test(`${r.name_nl} ${r.name_en}`)), 'no trace by key or name');
ok((await q('SELECT count(*)::int AS n FROM gift_calendar_holidays WHERE active AND in_catalogue'))[0].n === 36, 'catalogue still 36');
const prefs = await q('SELECT customer_id, holiday_id FROM customer_holiday_preferences');
ok(prefs.length === 2 && prefs.every((p) => [KERST, BF].includes(p.holiday_id)), 'followers of the three removed, other preferences kept');
ok((await q("SELECT merged_into FROM gift_calendar_holidays WHERE library_key = 'christmas_eve'"))[0].merged_into === null, 'merged_into pointer cleared');
const intents = await q('SELECT status, calendar_moment_type, calendar_moment_id, calendar_moment_year FROM lg_checkout_intents ORDER BY calendar_moment_year');
ok(intents.length === 2 && intents.some((i) => i.status === 'paid' && i.calendar_moment_id === null && i.calendar_moment_type === null && i.calendar_moment_year === null), 'intent tagged to Halloween kept, tag cleared');
ok(intents.some((i) => i.calendar_moment_id === VAL), 'other intent tag untouched');
const gifts = await q('SELECT status, calendar_moment_id, calendar_moment_type FROM gift_instances');
ok(gifts.length === 2 && gifts.some((g) => g.status === 'delivered' && g.calendar_moment_id === null && g.calendar_moment_type === null), 'Gift tagged to Prinsjesdag kept, tag cleared');
ok(gifts.some((g) => g.calendar_moment_id === VAL), 'other Gift tag untouched');
const acts = (await q('SELECT dedup_key FROM activities')).map((a) => a.dedup_key);
ok(acts.length === 2 && !acts.some((k) => k.startsWith(`cal-reminder:holiday:${H}`)), 'Halloween reminder activity removed, others kept');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
