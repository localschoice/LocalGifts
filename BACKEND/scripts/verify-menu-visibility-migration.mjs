/**
 * Migrations 224 (Dutch label) and 225 (menu visibility) on a throwaway in-memory Postgres (PGlite).
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-menu-visibility-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE_DIR, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const db = new PGlite();
await db.exec(`CREATE TABLE locations (id serial PRIMARY KEY, name text); INSERT INTO locations (name) VALUES ('a');
CREATE TABLE lg_cms_content (key text, locale text, value text, updated_at timestamptz);
INSERT INTO lg_cms_content VALUES ('gift.detail.in_parts','nl','Deels te besteden',now()), ('gift.detail.in_parts','en','Spend in parts',now());`);
for (const f of ['224_label_in_delen_te_besteden.sql', '225_menu_visibility.sql']) { const sql = readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'); await db.exec(sql); await db.exec(sql); }
ok('224 + 225 apply and rerun', true);
ok('NL label updated, EN untouched', (await db.query(`SELECT string_agg(locale||'='||value, ',' ORDER BY locale) v FROM lg_cms_content`)).rows[0].v === 'en=Spend in parts,nl=In delen te besteden');
ok('existing locations default to both', (await db.query('SELECT menu_visibility FROM locations')).rows[0].menu_visibility === 'both');
let refused = false; try { await db.exec(`UPDATE locations SET menu_visibility = 'nothing'`); } catch { refused = true; }
ok('unknown value refused', refused);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
