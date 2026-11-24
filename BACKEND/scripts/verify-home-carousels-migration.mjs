// Migration 238 (#37 homepage carousels) on a real Postgres (PGlite): seeds, one evergreen row, window rules per kind, key/kind
// immutable, href / MM-DD checks, link table cascade, safe to re-run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-home-carousels-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid()); INSERT INTO gifts (id) VALUES ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');`);
const sql = readFileSync(new URL('../db/migrations/238_home_carousels.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(`UPDATE home_carousels SET title_nl = 'Admin edit' WHERE key = 'blij'`);
await db.exec(sql);
ok(true, 'runs twice');
const q = async (s) => (await db.query(s)).rows;
const tryExec = async (s) => { try { await db.exec(s); return true; } catch { return false; } };

const rows = await q(`SELECT key, kind, starts_md, ends_md, active, see_all_href, background_image_url, title_nl FROM home_carousels ORDER BY key`);
ok(rows.length === 2, 'two seed rows');
const kerst = rows.find((r) => r.key === 'kerst'); const blij = rows.find((r) => r.key === 'blij');
ok(kerst?.kind === 'seasonal' && kerst.starts_md === '11-15' && kerst.ends_md === '12-26' && kerst.background_image_url === '/home/carousel-kerst.jpg', 'kerst seed');
ok(kerst?.see_all_href === '/give/occasions/kerst', 'kerst see-all');
ok(blij?.kind === 'evergreen' && blij.starts_md === null && blij.active === true, 'evergreen seed');
ok(blij?.title_nl === 'Admin edit', 're-run keeps Admin edits');

ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en) VALUES ('evergreen', 'blij-twee', 'a', 'b')`)), 'second evergreen refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en) VALUES ('seasonal', 'pasen', 'a', 'b')`)), 'seasonal without window refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md) VALUES ('seasonal', 'pasen', 'a', 'b', '13-01', '04-10')`)), 'bad MM-DD refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md) VALUES ('banner', 'pasen', 'a', 'b', '03-20', '04-10')`)), 'unknown kind refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md, see_all_href) VALUES ('seasonal', 'pasen', 'a', 'b', '03-20', '04-10', 'https://x.nl')`)), 'external href refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md, see_all_href) VALUES ('seasonal', 'pasen', 'a', 'b', '03-20', '04-10', '//x.nl')`)), 'protocol-relative href refused');
ok(!(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md) VALUES ('seasonal', 'pasen', ' ', 'b', '03-20', '04-10')`)), 'blank title refused');
ok(await tryExec(`INSERT INTO home_carousels (kind, key, title_nl, title_en, starts_md, ends_md) VALUES ('seasonal', 'oud-nieuw', 'a', 'b', '12-27', '01-02')`), 'wrapping seasonal accepted');
ok((await q(`SELECT see_all_href FROM home_carousels WHERE key = 'oud-nieuw'`))[0].see_all_href === '/discover', 'href default /discover');
ok(!(await tryExec(`UPDATE home_carousels SET key = 'xmas' WHERE key = 'kerst'`)), 'key immutable');
ok(!(await tryExec(`UPDATE home_carousels SET kind = 'evergreen', starts_md = NULL, ends_md = NULL WHERE key = 'kerst'`)), 'kind immutable');
ok(!(await tryExec(`UPDATE home_carousels SET starts_md = '11-01' WHERE key = 'blij'`)), 'evergreen cannot get a window');

const k = (await q(`SELECT id FROM home_carousels WHERE key = 'kerst'`))[0].id;
await db.exec(`INSERT INTO home_carousel_gifts (carousel_id, gift_id, sort_order) VALUES ('${k}', '00000000-0000-4000-8000-000000000001', 10), ('${k}', '00000000-0000-4000-8000-000000000002', 20)`);
ok(!(await tryExec(`INSERT INTO home_carousel_gifts (carousel_id, gift_id) VALUES ('${k}', '00000000-0000-4000-8000-000000000001')`)), 'gift linked once per carousel');
ok(!(await tryExec(`INSERT INTO home_carousel_gifts (carousel_id, gift_id) VALUES ('${k}', '00000000-0000-4000-8000-000000000009')`)), 'unknown gift refused (FK)');
await db.exec(`DELETE FROM gifts WHERE id = '00000000-0000-4000-8000-000000000002'`);
ok((await q(`SELECT count(*)::int AS n FROM home_carousel_gifts`))[0].n === 1, 'gift delete cascades');
await db.exec(`DELETE FROM home_carousels WHERE key = 'kerst'`);
ok((await q(`SELECT count(*)::int AS n FROM home_carousel_gifts`))[0].n === 0, 'carousel delete cascades');
const rls = await q(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('home_carousels', 'home_carousel_gifts')`);
ok(rls.length === 2 && rls.every((r) => r.relrowsecurity), 'RLS enabled');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
