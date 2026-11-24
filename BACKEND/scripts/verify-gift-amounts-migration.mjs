/**
 * scripts/verify-gift-amounts-migration.mjs - migration 215 (gifts.enabled_value_cents) on a throwaway in-memory Postgres (PGlite).
 * Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-gift-amounts-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const db = new PGlite();
await db.exec(`CREATE TABLE gifts (id serial PRIMARY KEY, type text NOT NULL, is_flexible_value boolean NOT NULL DEFAULT false, price_cents int, value_cents int);
INSERT INTO gifts (type, is_flexible_value, price_cents, value_cents) VALUES ('value', false, 2500, 2500), ('offer', false, 4000, null), ('value', true, 1000, 1000);`);
const sql = readFileSync(new URL('../db/migrations/215_gift_enabled_amounts.sql', import.meta.url), 'utf8').replace(/NOTIFY[^;]*;/, '');
await db.exec(sql); await db.exec(sql);
ok('215 applies and reruns', true);
ok('existing Gifts untouched (NULL)', (await db.query('SELECT count(*)::int n FROM gifts WHERE enabled_value_cents IS NULL')).rows[0].n === 3);
const tryUpd = async (id, arr) => { try { await db.query('UPDATE gifts SET enabled_value_cents = $2 WHERE id = $1', [id, arr]); return true; } catch { return false; } };
ok('flexible Value Gift: {2500,5000,7500} accepted', await tryUpd(3, [2500, 5000, 7500]));
ok('all five amounts accepted', await tryUpd(3, [1000, 2500, 5000, 7500, 10000]));
ok('an amount outside the list refused (EUR 20)', !(await tryUpd(3, [2000])));
ok('empty list refused', !(await tryUpd(3, [])));
ok('a fixed (non-flexible) Value Gift refused', !(await tryUpd(1, [2500])));
ok('an Offer refused', !(await tryUpd(2, [2500])));
ok('NULL accepted (clear)', await tryUpd(3, null));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
