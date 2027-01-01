/**
 * scripts/verify-theme-calendar-migration.mjs - migration 284 (Theme Calendar V3: holiday dates 2028-2030 + Home rows for the banner
 * pack's moments) on a throwaway in-memory Postgres (PGlite), after 238 and 272. Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-theme-calendar-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8').replace(/NOTIFY[^;]*;/g, '');
const db = new PGlite();
await db.exec(`CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE gift_calendar_holidays (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), library_key text UNIQUE, rule_type text NOT NULL DEFAULT 'fixed_date', explicit_dates jsonb);
INSERT INTO gift_calendar_holidays (library_key, rule_type, explicit_dates) VALUES
 ('valentines_day','fixed_date',NULL), ('easter','easter_offset',NULL), ('mothers_day','nth_weekday',NULL), ('fathers_day','nth_weekday',NULL),
 ('sinterklaas','fixed_date',NULL), ('grandparents_day','fixed_date',NULL), ('eid_al_fitr','explicit_dates','{"2026":"2026-03-20","2027":"2027-03-09"}'),
 ('new_year','fixed_date',NULL), ('hanukkah','explicit_dates','{"2026":"2026-12-04","2027":"2027-12-24","2028":"2028-12-13"}'),
 ('chinese_new_year','explicit_dates','{"2026":"2026-02-17","2027":"2027-02-06"}'), ('womens_day','fixed_date',NULL), ('kings_day','fixed_date',NULL),
 ('eid_al_adha','explicit_dates','{"2026":"2026-05-27","2027":"2027-05-16"}'), ('animal_day','fixed_date',NULL), ('diwali','explicit_dates',NULL),
 ('neighbours_day','explicit_dates','{"2026":"2026-09-26","2027":"2027-09-18"}');`);
await db.exec(read('238_home_carousels.sql'));
await db.exec(read('272_home_carousel_holidays.sql'));
const m = read('284_theme_calendar_v3.sql');
await db.exec(m); await db.exec(m);
ok('284 applies after 238 + 272 and reruns', true);

const hol = Object.fromEntries((await db.query('SELECT library_key, explicit_dates FROM gift_calendar_holidays')).rows.map((r) => [r.library_key, r.explicit_dates]));
ok('Eid al-Fitr gets 2028-2030, keeps 2026-2027', hol.eid_al_fitr['2026'] === '2026-03-20' && hol.eid_al_fitr['2028'] === '2028-02-26' && hol.eid_al_fitr['2030'] === '2030-02-05');
ok('Lunar New Year 2028-2030 added', hol.chinese_new_year['2029'] === '2029-02-13');
ok('a year Admin already entered is kept (Chanoeka 2028)', hol.hanukkah['2028'] === '2028-12-13' && hol.hanukkah['2029'] === '2029-12-01');
ok('a holiday with no dates yet gets the three years (Diwali)', hol.diwali?.['2028'] === '2028-10-17' && Object.keys(hol.diwali).length === 3);
ok('Burendag not extended', !hol.neighbours_day['2028']);
ok('rule-based holidays untouched', hol.easter === null && hol.kings_day === null);
ok('a holiday missing from the calendar (passover here) is skipped without error', !('passover' in hol));

const rows = (await db.query('SELECT key, holiday_key, lead_days, trail_days, display_order, active, title_en FROM home_carousels')).rows;
const by = Object.fromEntries(rows.map((r) => [r.key, r]));
ok('new rows seeded once each', ['nieuwjaar', 'chanoeka', 'lunar-new-year', 'vrouwendag', 'koningsdag', 'offerfeest', 'dierendag', 'diwali'].every((k) => rows.filter((r) => r.key === k).length === 1));
ok('a row whose holiday is missing is not seeded (vriendschap here)', !by.vriendschap);
ok('new rows follow their holiday, active', by.koningsdag.holiday_key === 'kings_day' && by.koningsdag.active === true && by.koningsdag.title_en === 'Give your city as a gift');
ok('existing rows keep their priority and win overlaps', by.sinterklaas.display_order === 5 && by.kerst.display_order === 10 && by.chanoeka.display_order > by.kerst.display_order && by['lunar-new-year'].display_order > by.valentijn.display_order);
ok('New Year runs after Christmas (5 days before, 7 after)', by.nieuwjaar.lead_days === 5 && by.nieuwjaar.trail_days === 7);
const count = (await db.query('SELECT count(*)::int AS n FROM home_carousels')).rows[0].n;
ok('rerun adds nothing (17 rows: 2 + 7 + 8)', count === 17);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
