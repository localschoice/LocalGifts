// Migration 242 (Surprise "Toon waarde op de cadeaubon") on a real Postgres (PGlite): boolean NOT NULL DEFAULT false, existing Gifts off,
// NULL refused, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-show-value-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`
  CREATE TABLE gifts (id text PRIMARY KEY, type text NOT NULL);
  INSERT INTO gifts VALUES ('g1', 'offer'), ('g2', 'value');
`);
const sql = readFileSync(new URL('../db/migrations/242_gift_show_value_on_voucher.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
const col = (await db.query(`SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name='gifts' AND column_name='show_value_on_voucher'`)).rows[0];
ok(col?.data_type === 'boolean', 'boolean column');
ok(col?.is_nullable === 'NO', 'NOT NULL');
ok(String(col?.column_default) === 'false', 'default false');
const existing = (await db.query(`SELECT id, show_value_on_voucher FROM gifts ORDER BY id`)).rows;
ok(existing.every((r) => r.show_value_on_voucher === false), 'existing Gifts start unchecked');
await db.exec(`INSERT INTO gifts (id, type) VALUES ('g3', 'offer')`);
ok((await db.query(`SELECT show_value_on_voucher FROM gifts WHERE id='g3'`)).rows[0].show_value_on_voucher === false, 'new Gift unchecked by default');
ok(await tryExec(`UPDATE gifts SET show_value_on_voucher=true WHERE id='g1'`), 'can be switched on');
ok((await db.query(`SELECT show_value_on_voucher FROM gifts WHERE id='g1'`)).rows[0].show_value_on_voucher === true, 'stored on');
ok(!(await tryExec(`UPDATE gifts SET show_value_on_voucher=NULL WHERE id='g2'`)), 'NULL refused');
const comment = (await db.query(`SELECT col_description('gifts'::regclass, (SELECT attnum FROM pg_attribute WHERE attrelid='gifts'::regclass AND attname='show_value_on_voucher')) AS c`)).rows[0].c;
ok(/purchaser/.test(comment ?? ''), 'column comment');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
