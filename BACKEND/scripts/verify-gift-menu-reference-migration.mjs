// Migration 240 (Gift Page V2 menu reference) on a real Postgres (PGlite): nullable uuid FK to location_menu_photos, cleared when the photo
// is deleted, unknown ids refused, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-gift-menu-reference-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
const P1 = '11111111-1111-1111-1111-111111111111';
const P2 = '22222222-2222-2222-2222-222222222222';
await db.exec(`
  CREATE TABLE location_menu_photos (id uuid PRIMARY KEY, location_id text NOT NULL, category text NOT NULL DEFAULT '');
  CREATE TABLE gifts (id text PRIMARY KEY, location_id text);
  INSERT INTO location_menu_photos VALUES ('${P1}', 'l1', 'Diner'), ('${P2}', 'l1', 'Lunch');
  INSERT INTO gifts VALUES ('g1', 'l1'), ('g2', 'l1');
`);
const sql = readFileSync(new URL('../db/migrations/240_gift_menu_reference.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
const col = (await db.query(`SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name='gifts' AND column_name='menu_photo_id'`)).rows[0];
ok(col?.data_type === 'uuid' && col?.is_nullable === 'YES', 'nullable uuid column');
const empty = (await db.query(`SELECT menu_photo_id FROM gifts WHERE id='g1'`)).rows[0];
ok(empty.menu_photo_id === null, 'existing Gifts start without a reference');
ok(await tryExec(`UPDATE gifts SET menu_photo_id='${P1}' WHERE id='g1'`), 'existing photo accepted');
ok(await tryExec(`UPDATE gifts SET menu_photo_id='${P2}' WHERE id='g2'`), 'second Gift, other photo accepted');
ok(!(await tryExec(`UPDATE gifts SET menu_photo_id='33333333-3333-3333-3333-333333333333' WHERE id='g2'`)), 'unknown photo refused');
ok(await tryExec(`UPDATE gifts SET menu_photo_id=NULL WHERE id='g2'`), 'NULL accepted (no preference)');
await db.exec(`DELETE FROM location_menu_photos WHERE id='${P1}'`);
const after = (await db.query(`SELECT menu_photo_id FROM gifts WHERE id='g1'`)).rows[0];
ok(after.menu_photo_id === null, 'deleting the photo clears the reference');
const g = (await db.query(`SELECT count(*)::int AS n FROM gifts`)).rows[0];
ok(g.n === 2, 'deleting a photo never deletes a Gift');
const idx = (await db.query(`SELECT 1 FROM pg_indexes WHERE indexname='idx_gifts_menu_photo_id'`)).rows.length;
ok(idx === 1, 'index exists');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
