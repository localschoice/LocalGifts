/**
 * scripts/verify-checkout-intent-75.mjs - migration 212 on a throwaway in-memory Postgres (PGlite). Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-checkout-intent-75.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const tryInsert = async (db, v) => { try { await db.query('INSERT INTO lg_checkout_intents (selected_value_cents) VALUES ($1)', [v]); return true; } catch { return false; } };

const db = new PGlite();
await db.exec(`CREATE TABLE lg_checkout_intents (id serial PRIMARY KEY, selected_value_cents integer,
  CONSTRAINT lg_checkout_intents_selected_value_cents_check CHECK (selected_value_cents IS NULL OR selected_value_cents IN (1000, 2500, 5000, 10000)))`);
ok('before 212: EUR 75 refused (the bug)', !(await tryInsert(db, 7500)));
const sql = readFileSync(new URL('../db/migrations/212_checkout_intent_75.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('212 applies and reruns', true);
for (const v of [1000, 2500, 5000, 7500, 10000, null]) ok(`after 212: ${v} accepted`, await tryInsert(db, v));
for (const v of [7000, 2000, 0]) ok(`after 212: ${v} still refused`, !(await tryInsert(db, v)));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
