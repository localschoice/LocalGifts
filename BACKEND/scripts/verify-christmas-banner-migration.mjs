// Migration 234 (Christmas page banner + copy) on a real Postgres (PGlite): only the kerst row, only while it holds the 18 Nov seed.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-christmas-banner-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE give_occasion_pages (key text PRIMARY KEY, title_en text, banner_text_nl text, banner_text_en text, banner_image_url text, updated_at timestamptz);
INSERT INTO give_occasion_pages VALUES
 ('kerst','Christmas gifts','Geef dit jaar iets lokaals onder de kerstboom.','Give something local under the tree this year.',NULL,NULL),
 ('verjaardag','Birthday gifts','Verras iemand.','Surprise someone.','/give-home/banner-verjaardag.jpg',NULL);`);
const sql = readFileSync(new URL('../db/migrations/234_christmas_page_banner.sql', import.meta.url), 'utf8');
await db.exec(sql);
const row = async (k) => (await db.query('SELECT * FROM give_occasion_pages WHERE key=$1', [k])).rows[0];
let k = await row('kerst');
ok(k.banner_image_url === '/give-home/banner-kerst.jpg', 'banner image set');
ok(k.banner_text_nl === 'Verras iemand met een bijzonder cadeau voor kerst.' && k.banner_text_en === 'Surprise someone with a special gift for Christmas.', 'NL/EN banner text');
ok(k.title_en === 'Christmas Gifts', 'EN title');
const v = await row('verjaardag');
ok(v.banner_text_nl === 'Verras iemand.' && v.updated_at === null, 'other occasions untouched');
// an Admin edit after the migration is never overwritten by a second run
await db.exec(`UPDATE give_occasion_pages SET banner_text_nl='Admin tekst', banner_image_url='/x.jpg' WHERE key='kerst'`);
await db.exec(sql);
k = await row('kerst');
ok(k.banner_text_nl === 'Admin tekst' && k.banner_image_url === '/x.jpg', 'second run keeps Admin edits');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
