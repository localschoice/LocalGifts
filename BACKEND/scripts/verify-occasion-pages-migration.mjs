/**
 * scripts/verify-occasion-pages-migration.mjs - migration 229 (Give Home V15 occasion pages) on a throwaway in-memory Postgres (PGlite).
 * Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-occasion-pages-migration.mjs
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
const throws = async (q, p) => { try { await db.query(q, p); return false; } catch { return true; } };
await db.exec(`CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title_nl text);
INSERT INTO gifts (id, title_nl) VALUES ('11111111-1111-1111-1111-111111111111', 'Diner'), ('22222222-2222-2222-2222-222222222222', 'Taart');`);
const sql = readFileSync(new URL('../db/migrations/229_give_occasion_pages.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('229 applies and reruns', true);
const rows = (await db.query('SELECT key, title_nl, banner_text_nl, countdown_rule, active, display_order, banner_image_url FROM give_occasion_pages ORDER BY display_order')).rows;
ok('exactly the three launch occasions, in order', rows.map((r) => r.key).join() === 'kerst,verjaardag,bedankje');
ok('exact NL titles', rows.map((r) => r.title_nl).join('|') === 'Kerstcadeaus|Verjaardagscadeaus|Bedankcadeaus');
ok('exact NL banner copy', rows[1].banner_text_nl === 'Verras iemand met een cadeau dat echt past.' && rows[2].banner_text_nl === 'Een klein gebaar, een groot verschil.');
ok('countdown only on Christmas', rows[0].countdown_rule === 'annual:12-25' && rows[1].countdown_rule === null && rows[2].countdown_rule === null);
ok('banners 02/03 on Birthday / Thank You; Christmas uses the neutral header', rows[0].banner_image_url === null && rows[1].banner_image_url.endsWith('banner-verjaardag.jpg') && rows[2].banner_image_url.endsWith('banner-bedankje.jpg'));
await db.query("UPDATE give_occasion_pages SET title_nl = 'Admin edit' WHERE key = 'kerst'");
await db.exec(sql);
ok('rerun never overwrites an Admin edit', (await db.query("SELECT title_nl FROM give_occasion_pages WHERE key='kerst'")).rows[0].title_nl === 'Admin edit');
ok('key is immutable', await throws("UPDATE give_occasion_pages SET key = 'xmas' WHERE key = 'kerst'"));
ok('duplicate key refused', await throws("INSERT INTO give_occasion_pages (key, title_nl, title_en, tile_label_nl, tile_label_en, tile_image_url) VALUES ('kerst','a','a','a','a','/x.jpg')"));
ok('invalid key refused', await throws("INSERT INTO give_occasion_pages (key, title_nl, title_en, tile_label_nl, tile_label_en, tile_image_url) VALUES ('Kerst Feest','a','a','a','a','/x.jpg')"));
ok('empty title refused', await throws("INSERT INTO give_occasion_pages (key, title_nl, title_en, tile_label_nl, tile_label_en, tile_image_url) VALUES ('pasen',' ','a','a','a','/x.jpg')"));
ok('invalid countdown rule refused', await throws("UPDATE give_occasion_pages SET countdown_rule = 'annual:13-01' WHERE key = 'verjaardag'"));
const page = (await db.query("SELECT id FROM give_occasion_pages WHERE key='verjaardag'")).rows[0].id;
await db.query('INSERT INTO give_occasion_page_gifts (occasion_page_id, gift_id, sort_order) VALUES ($1, $2, 10), ($1, $3, 20)', [page, '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111']);
ok('a Gift links once per page', await throws('INSERT INTO give_occasion_page_gifts (occasion_page_id, gift_id) VALUES ($1, $2)', [page, '11111111-1111-1111-1111-111111111111']));
ok('manual order kept', (await db.query('SELECT gift_id FROM give_occasion_page_gifts WHERE occasion_page_id = $1 ORDER BY sort_order', [page])).rows[0].gift_id === '22222222-2222-2222-2222-222222222222');
await db.query("DELETE FROM gifts WHERE id = '11111111-1111-1111-1111-111111111111'");
ok('deleting a Gift removes its link (cascade)', (await db.query('SELECT count(*)::int n FROM give_occasion_page_gifts')).rows[0].n === 1);
ok('RLS on for both tables', (await db.query("SELECT count(*)::int n FROM pg_class WHERE relname IN ('give_occasion_pages','give_occasion_page_gifts') AND relrowsecurity")).rows[0].n === 2);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
