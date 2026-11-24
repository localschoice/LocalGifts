// Migration 233 (EN Gift type name "Choice") on a real Postgres (PGlite): changes only EN rows with an old name, idempotent.
//   node scripts/verify-choice-name-migration.mjs   (PGLITE_DIR = folder of an installed @electric-sql/pglite)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR || '/tmp/pglite/node_modules/@electric-sql/pglite';
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE lg_cms_content (key text, locale text, value text, updated_at timestamptz, PRIMARY KEY (key, locale));
INSERT INTO lg_cms_content VALUES
 ('gift.detail.badge_value','en','Free Choice',null), ('gift.detail.badge_value','nl','Zelf kiezen',null),
 ('mygifts.gift_credit','en','Gift · Free Choice',null), ('gift.v2.credit_pill','en','FREE CHOICE',null),
 ('old.key','en','Your Choice',null), ('give.res.choices','en','Your choices',null), ('gift.detail.badge_offer','en','Surprise',null);`);
const sql = readFileSync(new URL('../db/migrations/233_gift_type_choice_cms.sql', import.meta.url), 'utf8');
await db.exec(sql);
const v = async (k, l = 'en') => (await db.query('SELECT value FROM lg_cms_content WHERE key=$1 AND locale=$2', [k, l])).rows[0]?.value;
ok(await v('gift.detail.badge_value') === 'Choice', 'badge -> Choice');
ok(await v('mygifts.gift_credit') === 'Gift · Choice', 'credit line -> Gift · Choice');
ok(await v('gift.v2.credit_pill') === 'CHOICE', 'pill -> CHOICE');
ok(await v('old.key') === 'Choice', 'Your Choice -> Choice');
ok(await v('give.res.choices') === 'Your choices', '"Your choices" (Give filters) untouched');
ok(await v('gift.detail.badge_value', 'nl') === 'Zelf kiezen', 'NL untouched');
ok(await v('gift.detail.badge_offer') === 'Surprise', 'Surprise untouched');
const before = (await db.query('SELECT count(*)::int n FROM lg_cms_content WHERE updated_at IS NOT NULL')).rows[0].n;
await db.exec(sql);
ok((await db.query('SELECT count(*)::int n FROM lg_cms_content WHERE updated_at IS NOT NULL')).rows[0].n === before, 'second run changes nothing');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
