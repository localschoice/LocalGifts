// Migration 250 (Suggest a Local Favourite: Google Place ID + address on lg_local_tips) on a real Postgres (PGlite): adds both columns,
// keeps existing tips, idempotent.
//   node scripts/verify-local-tips-google-migration.mjs   (PGLITE_DIR = folder of an installed @electric-sql/pglite)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR || '/tmp/pglite/node_modules/@electric-sql/pglite';
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`).catch(() => {});
await db.exec(`CREATE TABLE lg_local_tips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_name text NOT NULL, city text NOT NULL, dedupe_key text NOT NULL,
  category text, reason text, website_or_social text, tipper_email text, locale text NOT NULL DEFAULT 'nl',
  submissions_count integer NOT NULL DEFAULT 1, status text NOT NULL DEFAULT 'new', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO lg_local_tips (business_name, city, dedupe_key) VALUES ('Cafe X', 'Haarlem', 'cafe x|haarlem');`);
const sql = readFileSync(new URL('../db/migrations/250_local_tips_google_place.sql', import.meta.url), 'utf8');
await db.exec(sql);
const cols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name='lg_local_tips'`)).rows.map((r) => r.column_name);
ok(cols.includes('google_place_id') && cols.includes('address'), 'both columns added');
const old = (await db.query(`SELECT google_place_id, address FROM lg_local_tips WHERE business_name='Cafe X'`)).rows[0];
ok(old && old.google_place_id === null && old.address === null, 'existing tip kept, empty Google fields');
await db.exec(`INSERT INTO lg_local_tips (business_name, city, dedupe_key, google_place_id, address) VALUES ('Bakkerij', 'Haarlem', 'bakkerij|haarlem', 'ChIJbakery0001', 'Botermarkt 3')`);
ok((await db.query(`SELECT count(*)::int n FROM lg_local_tips WHERE google_place_id='ChIJbakery0001'`)).rows[0].n === 1, 'a Google tip can be stored');
await db.exec(sql);
ok((await db.query(`SELECT count(*)::int n FROM lg_local_tips`)).rows[0].n === 2, 'second run changes nothing');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
