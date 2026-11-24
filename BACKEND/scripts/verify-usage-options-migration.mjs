// Migration 237 (#34 / #40 usage options per Gift) on a real Postgres (PGlite): only the four known options, NULL allowed, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-usage-options-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE gifts (id text PRIMARY KEY); INSERT INTO gifts VALUES ('g1'), ('g2');`);
const sql = readFileSync(new URL('../db/migrations/237_gift_usage_options.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
ok(await tryExec(`UPDATE gifts SET usage_options = ARRAY['on_site','pickup','delivery','at_home'] WHERE id='g1'`), 'all four accepted');
ok(await tryExec(`UPDATE gifts SET usage_options = ARRAY['pickup'] WHERE id='g2'`), 'one accepted');
ok(await tryExec(`UPDATE gifts SET usage_options = NULL WHERE id='g2'`), 'NULL accepted');
ok(!(await tryExec(`UPDATE gifts SET usage_options = ARRAY['takeaway'] WHERE id='g2'`)), 'unknown refused');
ok(!(await tryExec(`UPDATE gifts SET usage_options = ARRAY['on_site','reservation'] WHERE id='g2'`)), 'mixed with unknown refused');
const r = (await db.query(`SELECT usage_options FROM gifts WHERE id='g1'`)).rows[0];
ok(r.usage_options.length === 4, 'stored as array');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
