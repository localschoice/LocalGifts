// Migration 239 (#3 business logo) on a real Postgres (PGlite): columns, status check, default, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-location-logo-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE locations (id text PRIMARY KEY, name text); INSERT INTO locations VALUES ('l1','A'), ('l2','B');`);
const sql = readFileSync(new URL('../db/migrations/239_location_logo.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
ok((await db.query(`SELECT logo_status FROM locations WHERE id='l1'`)).rows[0].logo_status === 'none', "existing rows default to 'none'");
for (const s of ['pending', 'approved', 'rejected', 'none']) ok(await tryExec(`UPDATE locations SET logo_status='${s}' WHERE id='l1'`), `${s} accepted`);
ok(!(await tryExec(`UPDATE locations SET logo_status='live' WHERE id='l1'`)), 'unknown status refused');
ok(!(await tryExec(`UPDATE locations SET logo_status=NULL WHERE id='l1'`)), 'NULL status refused');
ok(await tryExec(`UPDATE locations SET logo_url='https://x/a.png', logo_pending_url='https://x/b.png', logo_review_note='x', logo_reviewed_at=now(), logo_submitted_at=now() WHERE id='l2'`), 'all columns writable');
ok((await db.query(`SELECT count(*)::int n FROM pg_indexes WHERE indexname='locations_logo_pending_idx'`)).rows[0].n === 1, 'pending index');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
