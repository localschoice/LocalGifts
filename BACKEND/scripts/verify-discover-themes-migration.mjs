// Migration 251 (Discover theme circles) on a real Postgres (PGlite): tables, checks, defaults, cascades, area protection,
// updated_at trigger, RLS, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-discover-themes-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
const A = '00000000-0000-4000-8000-0000000000a1'; const G1 = '00000000-0000-4000-8000-000000000001'; const G2 = '00000000-0000-4000-8000-000000000002';
await db.exec(`CREATE TABLE areas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true);
  INSERT INTO areas (id, name, slug) VALUES ('${A}', 'Haarlem & Coast', 'haarlem-coast');
  CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid()); INSERT INTO gifts (id) VALUES ('${G1}'), ('${G2}');`);
const sql = readFileSync(new URL('../db/migrations/251_discover_themes.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql);
ok(true, 'runs twice');
const q = async (s) => (await db.query(s)).rows;
const tryExec = async (s) => { try { await db.exec(s); return true; } catch { return false; } };

ok(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en) VALUES ('${A}', 'Ontbijt op bed', 'Breakfast in bed')`), 'theme insert');
const t = (await q(`SELECT * FROM discover_themes`))[0];
ok(t.published === false && t.sort_order === 0 && t.category === null && t.thumbnail_url === null, 'theme defaults (unpublished)');
ok(!(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en) VALUES ('${A}', ' ', 'x')`)), 'blank name refused');
ok(!(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en) VALUES ('${A}', '${'x'.repeat(41)}', 'x')`)), 'name over 40 refused');
ok(!(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en, category) VALUES ('${A}', 'a', 'b', 'cars')`)), 'unknown category refused');
ok(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en, category) VALUES ('${A}', 'a', 'b', 'services_care')`), 'known category accepted');
ok(!(await tryExec(`INSERT INTO discover_themes (area_id, name_nl, name_en) VALUES ('00000000-0000-4000-8000-0000000000ff', 'a', 'b')`)), 'unknown area refused (FK)');

ok(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url, sort_order) VALUES ('${t.id}', '${G1}', 'https://x/1.jpg', 10), ('${t.id}', '${G1}', 'https://x/2.jpg', 20), ('${t.id}', '${G2}', 'https://x/3.jpg', 30)`), 'posts insert');
const p = (await q(`SELECT * FROM discover_theme_posts ORDER BY sort_order`))[0];
ok(p.text_position === 'bottom_left' && p.headline_nl === null && p.description_nl === null, 'post defaults (bottom left)');
ok(!(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url, text_position) VALUES ('${t.id}', '${G1}', 'https://x/9.jpg', 'center')`)), 'unknown text position refused');
ok(!(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url) VALUES ('${t.id}', '${G1}', ' ')`)), 'blank photo refused');
ok(!(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url, description_nl) VALUES ('${t.id}', '${G1}', 'https://x/9.jpg', '${'x'.repeat(161)}')`)), 'description over 160 refused');
ok(!(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url, headline_en) VALUES ('${t.id}', '${G1}', 'https://x/9.jpg', '${'x'.repeat(81)}')`)), 'headline over 80 refused');
ok(!(await tryExec(`INSERT INTO discover_theme_posts (theme_id, gift_id, photo_url) VALUES ('${t.id}', '00000000-0000-4000-8000-000000000009', 'https://x/9.jpg')`)), 'unknown gift refused (FK)');

const before = p.updated_at;
await db.exec(`SELECT pg_sleep(0.01); UPDATE discover_theme_posts SET text_position = 'top_left' WHERE id = '${p.id}'`);
const after = (await q(`SELECT updated_at FROM discover_theme_posts WHERE id = '${p.id}'`))[0].updated_at;
ok(new Date(after) > new Date(before), 'post updated_at follows edits');
ok(!(await tryExec(`DELETE FROM areas WHERE id = '${A}'`)), 'area with themes cannot be deleted');
await db.exec(`DELETE FROM gifts WHERE id = '${G2}'`);
ok((await q(`SELECT count(*)::int AS n FROM discover_theme_posts`))[0].n === 2, 'gift delete removes its posts');
await db.exec(`DELETE FROM discover_themes WHERE id = '${t.id}'`);
ok((await q(`SELECT count(*)::int AS n FROM discover_theme_posts`))[0].n === 0, 'theme delete removes its posts');
const rls = await q(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('discover_themes', 'discover_theme_posts')`);
ok(rls.length === 2 && rls.every((r) => r.relrowsecurity), 'RLS enabled');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
