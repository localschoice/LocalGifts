/**
 * scripts/verify-carousel-holidays-migration.mjs - migration 272 (Home seasonal carousel around a moving holiday + year schedule) on a
 * throwaway in-memory Postgres (PGlite), after 238. Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-carousel-holidays-migration.mjs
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
CREATE TABLE gift_calendar_holidays (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), library_key text UNIQUE);
INSERT INTO gift_calendar_holidays (library_key) VALUES ('valentines_day'), ('easter'), ('mothers_day'), ('fathers_day'), ('sinterklaas'), ('grandparents_day');`);
await db.exec(read('238_home_carousels.sql'));
const m272 = read('272_home_carousel_holidays.sql');
await db.exec(m272); await db.exec(m272);
ok('272 applies after 238 and reruns', true);
const rows = (await db.query('SELECT key, kind, holiday_key, starts_md, lead_days, trail_days, active, display_order FROM home_carousels ORDER BY display_order')).rows;
const by = Object.fromEntries(rows.map((r) => [r.key, r]));
ok('existing rows kept (kerst fixed window, blij evergreen)', by.kerst?.starts_md === '11-15' && by.kerst.holiday_key === null && by.blij?.kind === 'evergreen');
ok('year schedule seeded once each', ['valentijn', 'pasen', 'moederdag', 'grootouderdag', 'vaderdag', 'sinterklaas'].every((k) => rows.filter((r) => r.key === k).length === 1));
ok('a holiday missing from the calendar is not seeded (suikerfeest here)', !by.suikerfeest);
ok('seeded rows follow their holiday, active, no fixed dates', by.moederdag.holiday_key === 'mothers_day' && by.moederdag.starts_md === null && by.moederdag.active === true && by.moederdag.lead_days === 21);
ok('Sinterklaas outranks Christmas in their overlap', by.sinterklaas.display_order < by.kerst.display_order);
ok('the existing Christmas row gets default lead / trail days', by.kerst.lead_days === 21 && by.kerst.trail_days === 0);
const tryIns = async (sql) => { try { await db.exec(sql); return true; } catch { return false; } };
ok('seasonal with both a holiday and fixed dates refused', !(await tryIns(`INSERT INTO home_carousels (kind, key, title_nl, title_en, holiday_key, starts_md, ends_md) VALUES ('seasonal','x-both','a','b','easter','03-01','03-31')`)));
ok('seasonal with neither refused', !(await tryIns(`INSERT INTO home_carousels (kind, key, title_nl, title_en) VALUES ('seasonal','x-none','a','b')`)));
ok('lead days above 120 refused', !(await tryIns(`INSERT INTO home_carousels (kind, key, title_nl, title_en, holiday_key, lead_days) VALUES ('seasonal','x-lead','a','b','easter',121)`)));
ok('evergreen with a holiday refused', !(await tryIns(`UPDATE home_carousels SET holiday_key = 'easter' WHERE key = 'blij'`)));
ok('a holiday row can switch to fixed dates', await tryIns(`UPDATE home_carousels SET holiday_key = NULL, starts_md = '03-20', ends_md = '04-10' WHERE key = 'pasen'`));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
