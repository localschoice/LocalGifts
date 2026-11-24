/**
 * scripts/verify-classification-migration.mjs - migration 214 (classification cleanup + the 16 cuisines) on a throwaway in-memory
 * Postgres (PGlite), seeded with the live rows as read on 11 Nov 2026. Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-classification-migration.mjs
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
await db.exec(`
CREATE TABLE main_categories (id uuid PRIMARY KEY, name text, name_nl text, is_active boolean);
CREATE TABLE give_taxonomy_items (id uuid PRIMARY KEY, system_key text, "group" text, label_nl text, label_en text, active boolean, updated_at timestamptz);
CREATE TABLE give3_preferences (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE, label_nl text, label_en text, active boolean, updated_at timestamptz);
CREATE TABLE give3_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, key text NOT NULL, parent_id uuid, label_nl text NOT NULL,
  label_en text NOT NULL, display_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), UNIQUE (kind, key));
INSERT INTO main_categories VALUES
 ('3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc','Shops','Winkels',true),('9a3dae7b-2340-4373-bc39-fe41027f59f3','Eat & Drink','Eten & Drinken',true),
 ('53c1bc93-bc29-4647-a3a1-3909dc375fdc','Experiences','Ervaringen',true),('7f391da4-2212-41c1-8d6e-eff1b83ebeb8','Services','Diensten & Zorg',true);
INSERT INTO give_taxonomy_items VALUES
 ('bffe3906-b60a-4ee6-8dee-e416a4c86f94','food_drink','category','Eten & drinken','Food & drink',true,now()),
 ('3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc','shops','category','Shops','Shops',true,now()),
 ('9a3dae7b-2340-4373-bc39-fe41027f59f3','eat-drink','category','Eat & Drink','Eat & Drink',true,now()),
 ('91c20ece-07e9-4780-836f-77b4e5608126','things_to_do','category','Doen & beleven','Things to do',true,now()),
 ('a4f543d3-4ba2-4ede-91fe-07a732f5086a','relaxation_care','category','Ontspanning & verzorging','Relaxation',true,now()),
 ('53c1bc93-bc29-4647-a3a1-3909dc375fdc','experiences','category','Experiences','Experiences',true,now()),
 ('af59d26a-9864-4dd5-912b-1f294ad82c97','shopping','category','Shoppen','Shopping',true,now()),
 ('7f391da4-2212-41c1-8d6e-eff1b83ebeb8','services-care','category','Diensten & Zorg','Services',true,now()),
 ('9859a437-f950-4a8f-bf7e-d96238b0bdd4','useful_practical','category','Handig & praktisch','Useful',true,now()),
 ('00000000-0000-0000-0000-0000000000a1','birthday','occasion','Verjaardag','Birthday',true,now());
INSERT INTO give3_preferences (key,label_nl,label_en,active) VALUES ('food','Iets lekkers','Something tasty',true),('creative','Creativiteit & cultuur','Creativity',true),('sport','Sport & activiteiten','Sports',true);
INSERT INTO give3_options (id,kind,key,label_nl,label_en) VALUES ('2cbdbafb-b86b-4621-b744-37b7110e222e','refine_value','food','Lekker eten','Good food');
INSERT INTO give3_options (kind,key,parent_id,label_nl,label_en,display_order) SELECT 'cuisine', k, '2cbdbafb-b86b-4621-b744-37b7110e222e', nl, en, o FROM (VALUES
 ('italian','Italiaans','Italian',1),('japanese','Japans','Japanese',2),('thai','Thais','Thai',3),('indonesian','Indonesisch','Indonesian',4),
 ('surinamese','Surinaams','Surinamese',5),('indian','Indiaas','Indian',6),('turkish','Turks','Turkish',7),('greek','Grieks','Greek',8),('french','Frans','French',9),
 ('chinese','Chinees','Chinese',10),('korean','Koreaans','Korean',11),('vietnamese','Vietnamees','Vietnamese',12),('spanish','Spaans','Spanish',13),
 ('mexican','Mexicaans','Mexican',14),('american','Amerikaans','American',15),('mediterranean','Mediterraan','Mediterranean',16)) v(k,nl,en,o);
INSERT INTO give3_options (kind,key,label_nl,label_en) VALUES ('occasion','birthday','Verjaardag','Birthday');
`);
const italianId = (await db.query(`SELECT id FROM give3_options WHERE kind='cuisine' AND key='italian'`)).rows[0].id;
const sql = readFileSync(new URL('../db/migrations/214_classification_cleanup_cuisines.sql', import.meta.url), 'utf8');
await db.exec(sql);
const snap = async () => JSON.stringify((await db.query(`SELECT kind,key,label_nl,label_en,display_order,active FROM give3_options ORDER BY kind,key`)).rows);
const first = await snap();
await db.exec(sql);
ok('214 applies and a re-run changes nothing', first === await snap());

const cats = (await db.query(`SELECT system_key, label_nl, label_en, active FROM give_taxonomy_items WHERE "group"='category' ORDER BY system_key`)).rows;
ok('only the 4 main categories stay active', cats.filter((c) => c.active).map((c) => c.system_key).sort().join() === 'eat-drink,experiences,services-care,shops');
ok('5 old categories switched off, not deleted', cats.filter((c) => !c.active).length === 5);
ok('mirror names follow main_categories (Shops -> Winkels)', cats.find((c) => c.system_key === 'shops').label_nl === 'Winkels');
ok('occasion rows untouched', (await db.query(`SELECT active FROM give_taxonomy_items WHERE system_key='birthday'`)).rows[0].active === true);

const prefs = Object.fromEntries((await db.query(`SELECT key, label_nl, label_en, active FROM give3_preferences`)).rows.map((r) => [r.key, r]));
ok('"Iets lekkers" renamed to Eten & drinken / Food & Drink', prefs.food.label_nl === 'Eten & drinken' && prefs.food.label_en === 'Food & Drink' && prefs.food.active);
ok('"Creativiteit & cultuur" switched off', prefs.creative.active === false);
ok('other interests untouched', prefs.sport.active && prefs.sport.label_nl === 'Sport & activiteiten');

const cui = (await db.query(`SELECT id, key, label_nl, label_en, display_order, active, parent_id FROM give3_options WHERE kind='cuisine' ORDER BY display_order`)).rows;
const active = cui.filter((c) => c.active);
const brief = ['Italiaans', 'Chinees', 'Indonesisch', 'Indiaas', 'Mediterraans', 'Mexicaans', 'Nederlands', 'Vis & seafood', 'Japans & sushi', 'Thais', 'Surinaams', 'Turks', 'Frans', 'Midden-Oosters', 'Grill & BBQ', 'Wereldkeuken'];
ok('exactly the 16 cuisines of the brief, in its order', JSON.stringify(active.map((c) => c.label_nl)) === JSON.stringify(brief));
ok('display order 1..16', active.every((c, i) => c.display_order === i + 1));
ok('EN labels from the brief (Japanese & Sushi, International Cuisine)', active[8].label_en === 'Japanese & Sushi' && active[15].label_en === 'International Cuisine');
ok('existing ids kept (Italian)', active[0].id === italianId);
ok('5 old cuisines switched off, not deleted, after the active ones', cui.filter((c) => !c.active).map((c) => c.key).sort().join() === 'american,greek,korean,spanish,vietnamese' && cui.filter((c) => !c.active).every((c) => c.display_order > 100));
ok('new cuisines sit under the same parent', active.every((c) => c.parent_id === '2cbdbafb-b86b-4621-b744-37b7110e222e'));
ok('21 cuisine rows in total (16 + 5 off)', cui.length === 21);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
