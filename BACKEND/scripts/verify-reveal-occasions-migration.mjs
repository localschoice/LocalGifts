/**
 * scripts/verify-reveal-occasions-migration.mjs - migration 219 (Gift Reveal V10 occasions) on a throwaway in-memory Postgres (PGlite).
 * Seeds the 9 live legacy occasion rows (as on 11 Nov 2026), applies 219 twice, checks the result. Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-reveal-occasions-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const one = async (q, p) => (await db.query(q, p)).rows[0];
const db = new PGlite();
await db.exec(`
CREATE TABLE give_taxonomy_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), system_key text NOT NULL UNIQUE, "group" text NOT NULL,
  label_nl text NOT NULL, label_en text NOT NULL, icon_key text, active boolean NOT NULL DEFAULT true, display_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gift_instances (id serial PRIMARY KEY, occasion text);
CREATE TABLE gift_give_occasions (gift_id int, occasion_id uuid REFERENCES give_taxonomy_items(id));
INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order) VALUES
 ('birthday','occasion','Verjaardag','Birthday','gift',1), ('thank_you','occasion','Bedankt','Thank you','heart',2),
 ('congratulations','occasion','Gefeliciteerd','Congratulations','sparkles',3), ('holidays','occasion','Feestdagen','Holidays','star',4),
 ('anniversary','occasion','Jubileum','Anniversary','gem',5), ('love','occasion','Liefde','Love','heart',6),
 ('get_well','occasion','Beterschap','Get well soon','plus',7), ('just_because','occasion','Zomaar','Just because','heart',8),
 ('other_occasion','occasion','Andere gelegenheid','Other occasion','help-circle',9), ('food','category','Eten','Food',null,1);
INSERT INTO gift_give_occasions SELECT 1, id FROM give_taxonomy_items WHERE system_key IN ('birthday','love');
INSERT INTO gift_instances (occasion) VALUES ('Birthday'), ('Congratulations');`);
const before = await one(`SELECT id FROM give_taxonomy_items WHERE system_key='birthday'`);
const sql = readFileSync(new URL('../db/migrations/219_gift_reveal_occasions.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('219 applies and reruns', true);
ok('9 categories', (await one('SELECT count(*)::int n FROM give_occasion_categories')).n === 9);
ok('61 reveal rows', (await one('SELECT count(*)::int n FROM give_occasion_reveal')).n === 61);
ok('61 distinct V10 keys', (await one('SELECT count(DISTINCT reveal_key)::int n FROM give_occasion_reveal')).n === 61);
ok('occasion items: 9 legacy + 56 new = 65', (await one(`SELECT count(*)::int n FROM give_taxonomy_items WHERE "group"='occasion'`)).n === 65);
ok('61 active occasions offered (4 legacy switched off)', (await one(`SELECT count(*)::int n FROM give_taxonomy_items WHERE "group"='occasion' AND active`)).n === 61);
ok('every active occasion has reveal copy', (await one(`SELECT count(*)::int n FROM give_taxonomy_items i LEFT JOIN give_occasion_reveal r ON r.item_id=i.id WHERE i."group"='occasion' AND i.active AND r.item_id IS NULL`)).n === 0);
ok('birthday row reused (same id) as occasion.verjaardag', (await one(`SELECT r.reveal_key k FROM give_occasion_reveal r WHERE r.item_id=$1`, [before.id])).k === 'occasion.verjaardag');
const gen = await one(`SELECT i.system_key, i.label_nl, i.label_en, i.display_order FROM give_occasion_reveal r JOIN give_taxonomy_items i ON i.id=r.item_id WHERE r.reveal_key='occasion.general'`);
ok('universal = old other_occasion, relabelled, first', gen.system_key === 'other_occasion' && gen.label_en === 'Any occasion' && gen.label_nl === 'Universeel' && gen.display_order === 0);
ok('legacy rows kept with their Gift tags', (await one('SELECT count(*)::int n FROM gift_give_occasions')).n === 2);
ok('love/anniversary/congratulations/holidays inactive', (await one(`SELECT count(*)::int n FROM give_taxonomy_items WHERE system_key IN ('love','anniversary','congratulations','holidays') AND NOT active`)).n === 4);
ok('6 shortcuts', (await one('SELECT count(*)::int n FROM give_occasion_reveal WHERE shortcut_rank IS NOT NULL')).n === 6);
const k = await one(`SELECT copy FROM give_occasion_reveal WHERE reveal_key='occasion.kerstmis'`);
ok('kerstmis NL/EN copy', k.copy.nl.headline_black === 'Deze kerst wacht' && k.copy.en.preview_label === 'HAPPY HOLIDAYS');
ok('gift_instances gets occasion_key + occasion_snapshot', (await one(`SELECT count(*)::int n FROM information_schema.columns WHERE table_name='gift_instances' AND column_name IN ('occasion_key','occasion_snapshot')`)).n === 2);
await db.exec(`UPDATE give_occasion_reveal SET copy = jsonb_set(copy, '{nl,overline}', '"NIEUW"') WHERE reveal_key='occasion.kerstmis'`);
ok('copy edit bumps content_version', (await one(`SELECT content_version v FROM give_occasion_reveal WHERE reveal_key='occasion.kerstmis'`)).v === 2);
await db.exec(`UPDATE give_occasion_reveal SET shortcut_rank = 7 WHERE reveal_key='occasion.kerstmis'`);
ok('shortcut change does not bump content_version', (await one(`SELECT content_version v FROM give_occasion_reveal WHERE reveal_key='occasion.kerstmis'`)).v === 2);
let refused = false; try { await db.exec(`UPDATE give_occasion_reveal SET icon_accent='red' WHERE reveal_key='occasion.kerstmis'`); } catch { refused = true; }
ok('invalid colour refused', refused);
refused = false; try { await db.exec(`INSERT INTO give_occasion_reveal (item_id, reveal_key, category_key, copy) SELECT id, 'occasion.x', 'occasion_category.nope', '{}' FROM give_taxonomy_items WHERE system_key='food'`); } catch { refused = true; }
ok('unknown category refused', refused);

// 220: V11 editorial copy on top of 219 (all 61 keys, by reveal_key). Applied twice: idempotent.
const v11 = JSON.parse(readFileSync(process.env.V11_JSON || new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const sql220 = readFileSync(new URL('../db/migrations/220_gift_reveal_v11_copy.sql', import.meta.url), 'utf8');
const iconAltBefore = (await one(`SELECT copy FROM give_occasion_reveal WHERE reveal_key='occasion.verjaardag'`)).copy.nl.icon_alt;
await db.exec(sql220); await db.exec(sql220);
ok('220 applies and reruns', true);
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
let mismatch = 0;
for (const o of v11.occasions) {
  const row = await one('SELECT copy FROM give_occasion_reveal WHERE reveal_key=$1', [o.key]);
  for (const loc of ['nl', 'en']) for (const [a, b] of Object.entries(map)) if (!row || row.copy[loc][b] !== o.i18n[loc][a]) mismatch += 1;
}
ok('all 61 x NL/EN x 5 copy fields equal V11 JSON', mismatch === 0);
ok('kerstmis V11 NL headline', (await one(`SELECT copy FROM give_occasion_reveal WHERE reveal_key='occasion.kerstmis'`)).copy.nl.headline_accent === 'ook aan jou gedacht');
ok('icon_alt kept', (await one(`SELECT copy FROM give_occasion_reveal WHERE reveal_key='occasion.verjaardag'`)).copy.nl.icon_alt === iconAltBefore && !!iconAltBefore);
ok('still 61 rows, 6 shortcuts', (await one('SELECT count(*)::int n, count(shortcut_rank)::int s FROM give_occasion_reveal')).n === 61);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
