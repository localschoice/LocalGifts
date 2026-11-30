// Migration 255 (nationwide coverage) on a real Postgres (PGlite), on top of the 252 state with the live areas / cities / locations shape:
// every Dutch municipality ends up in one of the 14 regions, Regio Haarlem unchanged, no is_active touched, ids kept, Den Haag's EN name,
// locations without a city matched to the new places, re-run changes nothing.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-regions-full-coverage-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) { pass += 1; console.log(`  ok  ${m}`); } else { fail += 1; console.log(`FAIL  ${m}`); } };
const mig = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');

async function fresh() {
  const db = new PGlite();
  await db.exec(mig('064_areas_cities.sql'));
  await db.exec(`CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, coordinates jsonb);`);
  await db.exec(mig('065_locations_city_id.sql'));
  await db.exec(mig('076_areas_coordinates.sql'));
  await db.exec(mig('077_cities_coordinates.sql'));
  await db.exec(`CREATE TABLE delivery_areas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text,
      center_area_id uuid REFERENCES areas(id) ON DELETE RESTRICT, center_city_id uuid REFERENCES cities(id) ON DELETE RESTRICT);
    CREATE TABLE discover_themes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), area_id uuid NOT NULL REFERENCES areas(id) ON DELETE RESTRICT);`);
  return db;
}
const q = async (db, sql, params) => (await db.query(sql, params)).rows;

const db = await fresh();
await db.exec(`INSERT INTO areas (id, name, slug) VALUES ('0680b788-add2-4f1f-aa46-1a2769379599', 'Haarlem & Coast', 'haarlem-coast'), (gen_random_uuid(), 'Twente Area', 'twente-area');
  INSERT INTO cities (id, name, slug, area_id, coordinates) VALUES ('0ebcf0c1-31b3-47fc-9c02-2dbd8c37747d', 'Haarlem', 'haarlem', '0680b788-add2-4f1f-aa46-1a2769379599', '{"lat":52.3885317,"lng":4.6388048}');`);
await db.exec(mig('252_nationwide_regions.sql'));
const locs = [
  ['Leeuwarden shop', { lat: 53.2012, lng: 5.7999 }], ['Enschede shop', { lat: 52.2215, lng: 6.8937 }], ['Middelburg shop', { lat: 51.4988, lng: 3.6136 }],
  ['Venlo shop', { lat: 51.3704, lng: 6.1724 }], ['No coords', null], ['Abroad', { lat: 31.4, lng: 74.26 }],
];
for (const [name, c] of locs) await db.query('INSERT INTO locations (name, coordinates) VALUES ($1, $2)', [name, c ? JSON.stringify(c) : null]);
// Admin state after 252 that 255 must not touch
await db.exec(`UPDATE areas SET is_active = true WHERE slug = 'zwolle-area'; UPDATE cities SET is_active = false WHERE name = 'Velsen-Noord';`);
const before = Object.fromEntries((await q(db, 'SELECT id, name, area_id, is_active FROM cities')).map((c) => [c.id, c]));
const areasBefore = await q(db, 'SELECT id, slug, is_active FROM areas ORDER BY slug');

await db.exec(mig('255_regions_full_coverage.sql'));
ok(true, '255 applies on 252');
const cities = await q(db, 'SELECT c.*, a.slug region FROM cities c JOIN areas a ON a.id = c.area_id');
ok(cities.length === 2478, `2478 places nationwide (${cities.length})`);
const added = cities.filter((c) => !before[c.id]);
ok(added.length === 858, `858 new places (${added.length})`);
ok(added.every((c) => c.is_active && c.municipality && c.province && c.coordinates?.lat), 'new places active, with municipality, province, coordinates');
ok(Object.values(before).every((b) => { const c = cities.find((x) => x.id === b.id); return c && (c.name === b.name || (b.name === "'s-Gravenhage" && c.name === 'Den Haag')) && c.area_id === b.area_id && c.is_active === b.is_active; }), 'every 252 place kept: id, name (only \'s-Gravenhage -> Den Haag), region, is_active');
ok(JSON.stringify(await q(db, 'SELECT id, slug, is_active FROM areas ORDER BY slug')) === JSON.stringify(areasBefore), 'regions: same rows, is_active untouched (Zwolle stays on)');
ok(cities.filter((c) => c.region === 'haarlem-coast').length === 20, 'Regio Haarlem unchanged (20 places)');
const regionOf = (n) => cities.find((c) => c.name === n)?.region;
ok(regionOf('Leeuwarden') === 'groningen-area', 'Leeuwarden -> Regio Groningen');
ok(regionOf('Enschede') === 'zwolle-area', 'Enschede -> Regio Zwolle');
ok(regionOf('Middelburg') === 'rotterdam-area', 'Middelburg -> Regio Rotterdam');
ok(regionOf('Venlo') === 'eindhoven-area', 'Venlo -> Regio Eindhoven');
ok(regionOf('Lelystad') === 'amsterdam-area', 'Lelystad -> Regio Amsterdam');
ok((await q(db, `SELECT count(*)::int n FROM (SELECT name, area_id FROM cities GROUP BY 1, 2 HAVING count(*) > 1) d`))[0].n === 0, 'no duplicate name per region');
const munis = new Set(cities.flatMap((c) => String(c.municipality).split(' / ')));
ok(munis.size === 342, `all 342 municipalities covered (${munis.size})`);
const dh = (await q(db, `SELECT name_nl, name_en FROM areas WHERE slug = 'the-hague-coast'`))[0];
ok(dh.name_nl === 'Regio Den Haag' && dh.name_en === 'The Hague Area', `Den Haag: "${dh.name_nl}" / "${dh.name_en}"`);
ok(cities.find((c) => c.name === 'Den Haag')?.region === 'the-hague-coast' && !cities.some((c) => c.name === "'s-Gravenhage") && before[cities.find((c) => c.name === 'Den Haag').id], "'s-Gravenhage shown as Den Haag, id kept");
const L = Object.fromEntries((await q(db, 'SELECT l.name, c.name city FROM locations l LEFT JOIN cities c ON c.id = l.city_id')).map((r) => [r.name, r.city]));
ok(L['Leeuwarden shop'] === 'Leeuwarden' && L['Enschede shop'] === 'Enschede' && L['Middelburg shop'] === 'Middelburg' && L['Venlo shop'] === 'Venlo', `locations without a city matched to new places (${JSON.stringify(L)})`);
ok(L['No coords'] == null && L.Abroad == null, 'no coordinates / abroad: still no city');

// Admin renames the EN name; a re-run keeps it and adds nothing
await db.exec(`UPDATE areas SET name_en = 'The Hague Region' WHERE slug = 'the-hague-coast'`);
await db.exec(mig('255_regions_full_coverage.sql'));
ok((await q(db, 'SELECT count(*)::int n FROM cities'))[0].n === 2478, 're-run: no duplicates');
ok((await q(db, `SELECT name_en FROM areas WHERE slug = 'the-hague-coast'`))[0].name_en === 'The Hague Region', 're-run keeps an Admin EN name');
ok((await q(db, `SELECT is_active FROM cities WHERE name = 'Velsen-Noord'`))[0].is_active === false, 're-run keeps a place Admin switched off');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
