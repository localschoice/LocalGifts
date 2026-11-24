/**
 * Migration 223 (Give Step 1 refinements, labels) on a throwaway in-memory Postgres (PGlite) with the minimal tables it touches.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-give-step1-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE_DIR, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const one = async (q) => (await db.query(q)).rows[0];
const db = new PGlite();
await db.exec(`
CREATE TABLE give_taxonomy_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), system_key text UNIQUE, "group" text, label_nl text, label_en text, active boolean DEFAULT true);
CREATE TABLE give3_moments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE, label_nl text, label_en text, display_order int, updated_at timestamptz DEFAULT now());
CREATE TABLE give3_preferences (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE, label_nl text, label_en text, updated_at timestamptz DEFAULT now());
CREATE TABLE give3_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text, key text, parent_id uuid, label_nl text, label_en text, display_order int DEFAULT 0, active boolean DEFAULT true, updated_at timestamptz DEFAULT now(), UNIQUE (kind, key));
CREATE TABLE give3_occasion_links (occasion_option_id uuid, legacy_occasion_id uuid, PRIMARY KEY (occasion_option_id, legacy_occasion_id));
INSERT INTO give3_moments (key, label_nl, label_en, display_order) VALUES ('birthday','Verjaardag','Birthday',1),('holidays','Feestdagen','Holidays',2),('celebrate','Iets te vieren','Something to Celebrate',3),
 ('love','Liefde & samen zijn','Love & Togetherness',4),('thank_you','Bedankt','Thank You',5),('support','Een steuntje in de rug','A Little Support',6),('new_beginning','Succes & nieuw begin','Success & New Beginnings',7),
 ('just_because','Zomaar','Just Because',8),('for_myself','Voor mezelf','For Myself',9);
INSERT INTO give3_preferences (key, label_nl, label_en) VALUES ('sport','Sport & activiteiten','Sports & Activities');
INSERT INTO give3_options (kind, key, label_nl, label_en) VALUES ('occasion','christmas','Kerstmis','Christmas'),('occasion','anniversary','Jubileum','Anniversary'),('occasion','valentines','Valentijnsdag','Valentine''s Day'),
 ('offer','dinner','Diner','Dinner'),('diet','vegan','Vegan','Vegan'),('accessibility','wheelchair','Rolstoeltoegankelijk','Wheelchair Accessible'),('environment','city_centre','In het centrum','In the City Centre');
INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en) SELECT k, 'occasion', k, k FROM unnest(ARRAY['occasion.kerstmis','occasion.sinterklaas','occasion.nieuwjaar','occasion.pasen','occasion.geslaagd','occasion.geboorte','occasion.nieuwe_baan','occasion.relatiejubileum','occasion.huwelijksjubileum','occasion.werkjubileum','occasion.valentijnsdag','occasion.ik_denk_aan_je','get_well','occasion.sterkte','occasion.hart_onder_de_riem','occasion.troost','occasion.nieuwe_woning','occasion.diploma_behaald','occasion.pensioen']) k;`);
const sql = readFileSync(new URL('../db/migrations/223_give_step1_refinements.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('223 applies and reruns', true);
ok('20 refinement placements (5 moments x 4)', (await one('SELECT count(*)::int n FROM give3_moment_refinements')).n === 20);
ok('shared concepts have several parents (new_job 2, anniversary 2)', (await one(`SELECT count(*)::int n FROM give3_moment_refinements r JOIN give3_options o ON o.id = r.occasion_option_id WHERE o.key IN ('new_job','anniversary')`)).n === 4);
ok('existing occasion keys kept (no duplicate christmas)', (await one(`SELECT count(*)::int n FROM give3_options WHERE kind='occasion' AND key='christmas'`)).n === 1);
ok('every chip occasion links to an Admin occasion item', (await one(`SELECT count(*)::int n FROM give3_moment_refinements r WHERE NOT EXISTS (SELECT 1 FROM give3_occasion_links l WHERE l.occasion_option_id = r.occasion_option_id)`)).n === 0);
const order = (await db.query('SELECT key FROM give3_moments ORDER BY display_order')).rows.map((r) => r.key).join(',');
ok('moments in row-major order', order === 'birthday,thank_you,just_because,for_myself,holidays,celebrate,love,support,new_beginning');
ok('moment labels', (await one(`SELECT label_nl FROM give3_moments WHERE key='new_beginning'`)).label_nl === 'Succes & nieuwe start');
ok('Iets actiefs', (await one(`SELECT label_nl, label_en FROM give3_preferences WHERE key='sport'`)).label_en === 'Get Active');
ok('option labels', (await one(`SELECT label_nl FROM give3_options WHERE kind='accessibility' AND key='wheelchair'`)).label_nl === 'Rolstoelvriendelijk' && (await one(`SELECT label_nl FROM give3_options WHERE kind='offer' AND key='dinner'`)).label_nl === 'Uit eten / Diner');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
