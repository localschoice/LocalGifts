// Migration 253 (Google listing links, client answer 4) on a real Postgres (PGlite): table + checks, one live link per location,
// one row per (location, place), cascade on location delete, idempotent.
//   node scripts/verify-google-links-migration.mjs   (PGLITE_DIR = folder of an installed @electric-sql/pglite)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR || '/tmp/pglite/node_modules/@electric-sql/pglite';
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const throws = async (q) => { try { await db.exec(q); return false; } catch { return true; } };
const db = new PGlite();
await db.exec(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`).catch(() => {});
await db.exec(`CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, google_place_id text);
INSERT INTO locations (id, name, google_place_id) VALUES ('00000000-0000-0000-0000-00000000000a', 'Soulfood Originals', 'ChIJsnelly'), ('00000000-0000-0000-0000-00000000000b', 'Happy pizza', NULL);`);
const sql = readFileSync(new URL('../db/migrations/253_google_place_links.sql', import.meta.url), 'utf8');
await db.exec(sql);
const A = '00000000-0000-0000-0000-00000000000a'; const B = '00000000-0000-0000-0000-00000000000b';
ok((await db.query(`SELECT google_place_id FROM locations WHERE id='${A}'`)).rows[0].google_place_id === 'ChIJsnelly', 'existing location data untouched');
ok((await db.query(`SELECT count(*)::int n FROM location_google_links`)).rows[0].n === 0, 'no rows created by the migration');
await db.exec(`INSERT INTO location_google_links (location_id, place_id, status, source, google_name, match_score, match_reason) VALUES ('${A}', 'ChIJsnelly', 'pending', 'business', 'Snelly', 0.5, 'address_only')`);
ok(await throws(`INSERT INTO location_google_links (location_id, place_id, status) VALUES ('${A}', 'ChIJsnelly', 'auto')`), 'one row per location + place');
ok(await throws(`INSERT INTO location_google_links (location_id, place_id, status) VALUES ('${A}', 'ChIJx', 'maybe')`), 'status check');
ok(await throws(`INSERT INTO location_google_links (location_id, place_id, status, source) VALUES ('${A}', 'ChIJx', 'auto', 'robot')`), 'source check');
await db.exec(`INSERT INTO location_google_links (location_id, place_id, status) VALUES ('${A}', 'ChIJlive1', 'auto')`);
ok(await throws(`INSERT INTO location_google_links (location_id, place_id, status) VALUES ('${A}', 'ChIJlive2', 'approved')`), 'only one live link per location');
await db.exec(`INSERT INTO location_google_links (location_id, place_id, status) VALUES ('${A}', 'ChIJold', 'rejected'), ('${A}', 'ChIJold2', 'unlinked'), ('${B}', 'ChIJlive3', 'approved')`);
ok((await db.query(`SELECT count(*)::int n FROM location_google_links`)).rows[0].n === 5, 'rejected / unlinked rows alongside a live one');
await db.exec(`UPDATE location_google_links SET status='unlinked' WHERE place_id='ChIJlive1'; UPDATE location_google_links SET status='approved' WHERE place_id='ChIJsnelly';`);
ok((await db.query(`SELECT status FROM location_google_links WHERE place_id='ChIJsnelly'`)).rows[0].status === 'approved', 'a pending link can be approved once the old one is unlinked');
await db.exec(sql);
ok((await db.query(`SELECT count(*)::int n FROM location_google_links`)).rows[0].n === 5, 'second run changes nothing');
await db.exec(`DELETE FROM locations WHERE id='${B}'`);
ok((await db.query(`SELECT count(*)::int n FROM location_google_links WHERE location_id='${B}'`)).rows[0].n === 0, 'rows go with the location');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
