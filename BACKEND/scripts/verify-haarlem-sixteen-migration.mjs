// Migration 258 (Regio Haarlem = exactly 16 places) on PGlite, on top of 252 + 255: the four extra places are switched off (not deleted),
// the 16 stay on, other regions untouched, re-run is a no-op.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-haarlem-sixteen-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) { pass += 1; console.log(`  ok  ${m}`); } else { fail += 1; console.log(`FAIL  ${m}`); } };
const mig = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');
const db = new PGlite();
const q = async (sql) => (await db.query(sql)).rows;
await db.exec(mig('064_areas_cities.sql'));
await db.exec(`CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, coordinates jsonb);`);
await db.exec(mig('065_locations_city_id.sql'));
await db.exec(mig('076_areas_coordinates.sql'));
await db.exec(mig('077_cities_coordinates.sql'));
await db.exec(`CREATE TABLE delivery_areas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), center_area_id uuid REFERENCES areas(id), center_city_id uuid REFERENCES cities(id));`);
await db.exec(mig('252_nationwide_regions.sql'));
await db.exec(mig('255_regions_full_coverage.sql'));
const SIXTEEN = ['Aerdenhout', 'Bentveld', 'Bloemendaal', 'Driehuis', 'Haarlem', 'Halfweg', 'Heemstede', 'IJmuiden', 'Overveen', 'Santpoort-Noord', 'Santpoort-Zuid', 'Spaarndam', 'Velserbroek', 'Vogelenzang', 'Zandvoort', 'Zwanenburg'];
const before = await q(`SELECT c.id, c.name, c.is_active, a.slug FROM cities c JOIN areas a ON a.id = c.area_id`);
await db.exec(`INSERT INTO locations (name, city_id) SELECT 'Shop in Bennebroek', id FROM cities WHERE name = 'Bennebroek'`);
await db.exec(mig('258_haarlem_sixteen_places.sql'));
await db.exec(mig('258_haarlem_sixteen_places.sql'));
ok(true, '258 applies and re-runs');
const h = await q(`SELECT c.name, c.is_active FROM cities c JOIN areas a ON a.id = c.area_id WHERE a.slug = 'haarlem-coast' ORDER BY c.name`);
ok(h.length === 20, 'all 20 Haarlem rows still exist (nothing deleted)');
ok(JSON.stringify(h.filter((c) => c.is_active).map((c) => c.name)) === JSON.stringify(SIXTEEN), `exactly the 16 active: ${h.filter((c) => c.is_active).map((c) => c.name).join(', ')}`);
ok(h.filter((c) => !c.is_active).map((c) => c.name).join() === 'Bennebroek,Velsen-Noord,Velsen-Zuid,Vijfhuizen', 'the four extra places switched off');
const after = await q(`SELECT c.id, c.name, c.is_active, a.slug FROM cities c JOIN areas a ON a.id = c.area_id`);
ok(after.filter((c) => c.slug !== 'haarlem-coast').every((c) => before.find((b) => b.id === c.id)?.is_active === c.is_active), 'other regions untouched');
ok((await q(`SELECT c.name FROM locations l JOIN cities c ON c.id = l.city_id`))[0]?.name === 'Bennebroek', 'a location linked to a switched-off place keeps its link');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
