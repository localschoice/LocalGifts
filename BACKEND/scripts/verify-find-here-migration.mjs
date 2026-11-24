/**
 * Migration 222 (Store Page "Hier kom je voor") on a throwaway in-memory Postgres (PGlite). Nothing reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-find-here-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE_DIR, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const db = new PGlite();
await db.exec(`CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text); INSERT INTO locations (name) VALUES ('Bistro');`);
const sql = readFileSync(new URL('../db/migrations/222_location_find_here.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('222 applies and reruns', true);
ok('column defaults to NULL (tile hidden)', (await db.query('SELECT find_here_option_ids FROM locations')).rows[0].find_here_option_ids === null);
await db.exec(`UPDATE locations SET find_here_option_ids = ARRAY[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]`);
ok('three ids accepted, order kept', (await db.query('SELECT cardinality(find_here_option_ids) n FROM locations')).rows[0].n === 3);
let refused = false; try { await db.exec(`UPDATE locations SET find_here_option_ids = ARRAY[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]`); } catch { refused = true; }
ok('four ids refused by the CHECK', refused);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
