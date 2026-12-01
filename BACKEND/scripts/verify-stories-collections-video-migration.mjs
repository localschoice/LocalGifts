// Migration 259 (story circles #6, collections #10, Gift video #9) on a real Postgres (PGlite), applied on top of 251 with live-like
// rows: slugs backfilled (unique, accents dropped), mixed category, cover FK (SET NULL), top_left -> top_right, media_type, collection
// seeded from the slides in slide order without duplicates, gifts.video_url, gift_media_videos, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-stories-collections-video-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
const A = '00000000-0000-4000-8000-0000000000a1'; const L = '00000000-0000-4000-8000-0000000000b1';
const G = (n) => `00000000-0000-4000-8000-00000000000${n}`;
await db.exec(`CREATE TABLE areas (id uuid PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true);
  INSERT INTO areas (id, name, slug) VALUES ('${A}', 'Haarlem & Coast', 'haarlem-coast');
  CREATE TABLE locations (id uuid PRIMARY KEY); INSERT INTO locations (id) VALUES ('${L}');
  CREATE TABLE gifts (id uuid PRIMARY KEY); INSERT INTO gifts (id) VALUES ('${G(1)}'), ('${G(2)}'), ('${G(3)}');`);
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');
await db.exec(read('251_discover_themes.sql'));
const q = async (s) => (await db.query(s)).rows;
const tryExec = async (s) => { try { await db.exec(s); return true; } catch { return false; } };
await db.exec(`INSERT INTO discover_themes (id, area_id, name_nl, name_en, published, category, created_at) VALUES
  ('10000000-0000-4000-8000-000000000001', '${A}', 'Ontbijt op bed', 'Breakfast in bed', true, 'eat_drink', now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000002', '${A}', 'Ontbijt op bed', 'Breakfast', true, NULL, now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000003', '${A}', 'Crème brûlée & café', 'Dessert', false, NULL, now());
  INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url, text_position, sort_order) VALUES
  ('10000000-0000-4000-8000-000000000001', '${G(2)}', 'https://x/a.jpg', 'top_left', 10),
  ('10000000-0000-4000-8000-000000000001', '${G(1)}', 'https://x/b.jpg', 'bottom_left', 20),
  ('10000000-0000-4000-8000-000000000001', '${G(2)}', 'https://x/c.jpg', 'bottom_left', 30),
  ('10000000-0000-4000-8000-000000000002', '${G(3)}', 'https://x/d.jpg', 'bottom_left', 10);`);
const sql = read('259_stories_collections_video.sql');
await db.exec(sql);
await db.exec(sql);
ok(true, 'runs twice on top of 251');

const themes = await q(`SELECT id, slug, content_version, last_reset_type FROM discover_themes ORDER BY created_at`);
ok(JSON.stringify(themes.map((t) => t.slug)) === JSON.stringify(['ontbijt-op-bed', 'ontbijt-op-bed-2', 'creme-brulee-cafe']), `slugs ${themes.map((t) => t.slug)}`);
ok(themes.every((t) => t.content_version === 1 && t.last_reset_type === null), 'content_version 1, no reset yet');
ok(!(await tryExec(`UPDATE discover_themes SET slug = 'ontbijt-op-bed' WHERE slug = 'ontbijt-op-bed-2'`)), 'slug unique');
ok(!(await tryExec(`UPDATE discover_themes SET slug = 'Bad Slug' WHERE slug = 'ontbijt-op-bed-2'`)), 'slug format checked');
ok(await tryExec(`UPDATE discover_themes SET category = 'mixed' WHERE slug = 'ontbijt-op-bed-2'`), 'mixed category accepted');
ok(!(await tryExec(`UPDATE discover_themes SET category = 'rainbow' WHERE slug = 'ontbijt-op-bed-2'`)), 'unknown category refused');
ok(!(await tryExec(`UPDATE discover_themes SET last_reset_type = 'automatic' WHERE slug = 'ontbijt-op-bed-2'`)), 'reset type checked');
ok(await tryExec(`UPDATE discover_themes SET last_reset_type = 'manual', last_reset_at = now(), content_version = 2 WHERE slug = 'ontbijt-op-bed-2'`), 'manual reset stored');
ok(!(await tryExec(`UPDATE discover_themes SET description_nl = '${'x'.repeat(201)}' WHERE slug = 'ontbijt-op-bed'`)), 'description max 200');

const posts = await q(`SELECT photo_url, text_position, media_type FROM discover_theme_posts ORDER BY photo_url`);
ok(posts.find((p) => p.photo_url === 'https://x/a.jpg').text_position === 'top_right', 'top_left moved to top_right');
ok(posts.every((p) => p.media_type === 'photo'), 'existing slides are photos');
ok(!(await tryExec(`UPDATE discover_theme_posts SET text_position = 'top_left'`)), 'top_left no longer allowed');
ok(!(await tryExec(`UPDATE discover_theme_posts SET media_type = 'gif'`)), 'media type checked');

const coll = await q(`SELECT theme_id, gift_id, sort_order FROM discover_theme_gifts ORDER BY theme_id, sort_order`);
const t1 = coll.filter((c) => c.theme_id === '10000000-0000-4000-8000-000000000001');
ok(JSON.stringify(t1.map((c) => c.gift_id)) === JSON.stringify([G(2), G(1)]) && t1[0].sort_order === 10, `collection seeded in slide order without duplicates (${t1.map((c) => c.gift_id)})`);
ok(coll.length === 3, 'theme 2 seeded, theme 3 (no slides) empty');
ok(!(await tryExec(`INSERT INTO discover_theme_gifts (theme_id, gift_id) VALUES ('10000000-0000-4000-8000-000000000001', '${G(1)}')`)), 'a Gift once per collection');

const p1 = (await q(`SELECT id FROM discover_theme_posts WHERE photo_url = 'https://x/b.jpg'`))[0].id;
await db.exec(`UPDATE discover_themes SET cover_post_id = '${p1}' WHERE slug = 'ontbijt-op-bed'`);
await db.exec(`DELETE FROM discover_theme_posts WHERE id = '${p1}'`);
ok((await q(`SELECT cover_post_id FROM discover_themes WHERE slug = 'ontbijt-op-bed'`))[0].cover_post_id === null, 'deleting the cover slide clears the cover');
await db.exec(`DELETE FROM gifts WHERE id = '${G(3)}'`);
ok((await q(`SELECT count(*)::int AS n FROM discover_theme_gifts WHERE gift_id = '${G(3)}'`))[0].n === 0, 'gift delete leaves collections');

ok(await tryExec(`UPDATE gifts SET video_url = 'https://x/v.mp4' WHERE id = '${G(1)}'`), 'gifts.video_url');
ok(await tryExec(`INSERT INTO gift_media_videos (location_id, url, storage_path) VALUES ('${L}', 'https://x/v.mp4', 'gift-media/x/v.mp4')`), 'video row');
ok((await q(`SELECT status, mime_type FROM gift_media_videos`))[0].status === 'uploading', 'video starts uploading');
ok(!(await tryExec(`UPDATE gift_media_videos SET status = 'done'`)), 'video status checked');
ok(!(await tryExec(`INSERT INTO gift_media_videos (location_id, url, storage_path) VALUES ('${L}', 'https://x/v.mp4', 'p')`)), 'video url unique');
const rls = await q(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('discover_theme_gifts', 'gift_media_videos')`);
ok(rls.length === 2 && rls.every((r) => r.relrowsecurity), 'RLS enabled');
await db.exec(`DELETE FROM discover_themes WHERE slug = 'ontbijt-op-bed'`);
ok((await q(`SELECT count(*)::int AS n FROM discover_theme_gifts WHERE theme_id = '10000000-0000-4000-8000-000000000001'`))[0].n === 0, 'story delete removes its collection');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
