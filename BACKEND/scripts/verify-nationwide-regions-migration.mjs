// Migration 252 (nationwide regions) on a real Postgres (PGlite), on top of migrations 064/065/076/077/099 with the 12 live areas, the
// 8 live Haarlem & Coast cities (incl. the test city "Lahore") and locations shaped like the live ones (city set, city missing with
// coordinates, city missing without coordinates, Lahore locations, a delivery area centred on Haarlem, customer preferences).
// Checks: 14 regions with NL/EN names, ids + slugs kept, only Regio Haarlem active, Twente removed, every place with coordinates and
// municipality, the client's Haarlem list complete, Lahore gone, locations matched by coordinates, re-run changes nothing and keeps
// Admin's later activation.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-nationwide-regions-migration.mjs
// Optional LIVE_JSON=<read-only dump {areas, cities, locations, delivery_areas}> runs the same migration on that exact copy and prints counts.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) { pass += 1; console.log(`  ok  ${m}`); } else { fail += 1; console.log(`FAIL  ${m}`); } };
const mig = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');
const SQL = mig('252_nationwide_regions.sql');

const AREAS = [
  ['0680b788-add2-4f1f-aa46-1a2769379599', 'Haarlem & Coast', 'haarlem-coast'], ['d9ab4b42-70e6-47eb-ad33-fb6446919a65', 'Rotterdam Area', 'rotterdam-area'],
  ['d051c6f0-9bed-43a8-a3e5-1673cdaaa604', 'The Hague & Coast', 'the-hague-coast'], ['51272f63-9dd5-416e-bf3c-f8f88ea1bcee', 'Leiden & Dunes', 'leiden-dunes'],
  ['964af518-cdfb-4e07-8bbf-dcb3217e3ee7', 'Groningen Area', 'groningen-area'], ['3bd8327b-faaf-4b91-9770-24c95fe3c776', 'Maastricht Hills', 'maastricht-hills'],
  ['3a53366f-02ea-429f-bfcd-621dedd451bf', 'Brabant Area', 'brabant-area'], ['91096eab-3889-4a1c-b71b-b193715a736e', 'Eindhoven Area', 'eindhoven-area'],
  ['df5b4a76-fd4c-4879-aed0-8a5db39c13cb', 'Twente Area', 'twente-area'], ['ae031763-f16c-4ac6-ab58-53d6d2844e73', 'Utrecht Area', 'utrecht-area'],
  ['8b180ab7-41e4-4afc-8512-5e53f47a66f4', 'Alkmaar & North Coast', 'alkmaar-north-coast'], ['7a520708-c7d7-4ffb-880f-225322c3f252', 'Amsterdam Area', 'amsterdam-area'],
];
const HC = AREAS[0][0];
const CITIES = [
  ['6cebdd24-ac62-4c19-92c2-cea93773d50f', 'Zandvoort', 52.3595223, 4.5350259], ['8336f9bc-a9bd-4c75-859c-aeb0e8015fcf', 'Ijmuiden', 52.4560208, 4.5648956],
  ['45db5686-e867-4058-b314-17256b7ebcb5', 'Bloemendaal', 52.3742917, 4.5915347], ['25975342-e2e2-457c-b84e-9268bdb0e0c7', 'Overveen', 52.3934144, 4.6115554],
  ['e639d32d-3cf7-44b6-aabb-13558d364ff9', 'Heemstede', 52.3528406, 4.6217323], ['62c07854-97e6-424a-a8c3-6d3a5c05161a', 'Lahore', 31.5656822, 74.3141829],
  ['4059bad6-ee32-4459-ab0b-1d636e54fe18', 'Aerdenhout', 52.3629912, 4.5909112], ['0ebcf0c1-31b3-47fc-9c02-2dbd8c37747d', 'Haarlem', 52.3885317, 4.6388048],
];
const id = (name) => CITIES.find((c) => c[1] === name)[0];

async function freshDb() {
  const db = new PGlite();
  await db.exec(mig('064_areas_cities.sql'));
  await db.exec(`CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, coordinates jsonb);`);
  await db.exec(mig('065_locations_city_id.sql'));
  await db.exec(mig('076_areas_coordinates.sql'));
  await db.exec(mig('077_cities_coordinates.sql'));
  await db.exec(`CREATE TABLE delivery_areas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text,
      center_area_id uuid REFERENCES areas(id) ON DELETE RESTRICT, center_city_id uuid REFERENCES cities(id) ON DELETE RESTRICT);
    CREATE TABLE lg_customer_preferences (customer_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), preferred_city_id uuid REFERENCES cities(id) ON DELETE SET NULL);
    -- migration 251 (Discover themes), may be applied before 252
    CREATE TABLE discover_themes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), area_id uuid NOT NULL REFERENCES areas(id) ON DELETE RESTRICT, name_nl text);`);
  return db;
}
const q = async (db, sql, params) => (await db.query(sql, params)).rows;

// ── 1. Realistic fixture ────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const db = await freshDb();
  for (const [aid, name, slug] of AREAS) await db.query('INSERT INTO areas (id, name, slug, is_active) VALUES ($1, $2, $3, true)', [aid, name, slug]);
  for (const [cid, name, lat, lng] of CITIES) {
    await db.query('INSERT INTO cities (id, name, slug, area_id, coordinates) VALUES ($1, $2, lower($2), $3, $4)', [cid, name, HC, JSON.stringify({ lat, lng })]);
  }
  const locs = [
    ['Tropic (Haarlem, has city)', id('Haarlem'), { lat: 52.380, lng: 4.636 }],
    ['Spoedservice Zwolle (no city)', null, { lat: 52.514, lng: 6.121 }],
    ['De broodzaak Amsterdam (no city)', null, { lat: 52.312, lng: 4.947 }],
    ['Cafe de Boom Katwijk (no city)', null, { lat: 52.2039, lng: 4.3959 }],
    ['Santpoort shop (no city)', null, { lat: 52.4255, lng: 4.6280 }],
    ['Smoke test (no city, no coords)', null, null],
    ['Text coords (no city)', null, { lat: '52.3742', lng: '4.5915' }],
    ['Bad coords (no city)', null, { lat: 'n/a', lng: '' }],
    ['Dahba (Lahore)', id('Lahore'), { lat: 31.408, lng: 74.261 }],
    ['Memphis (Lahore)', id('Lahore'), { lat: 31.408, lng: 74.261 }],
    ['Chai Wala (Lahore)', id('Lahore'), { lat: 41.289, lng: 69.311 }],
    ['Lahore-tagged but in Velserbroek', id('Lahore'), { lat: 52.4400, lng: 4.6500 }],
  ];
  for (const [name, cityId, coords] of locs) await db.query('INSERT INTO locations (name, city_id, coordinates) VALUES ($1, $2, $3)', [name, cityId, coords ? JSON.stringify(coords) : null]);
  await db.query(`INSERT INTO delivery_areas (name, center_city_id) VALUES ('Haarlem Center', $1), ('Haarlem Outer', $1)`, [id('Haarlem')]);
  await db.query(`INSERT INTO lg_customer_preferences (preferred_city_id) VALUES ($1), ($1), ($2), ($3)`, [id('Haarlem'), id('Bloemendaal'), id('Lahore')]);
  await db.query(`INSERT INTO discover_themes (area_id, name_nl) VALUES ($1, 'Kerst')`, [HC]);

  await db.exec(SQL);
  ok(true, '252 applies');

  const areas = await q(db, 'SELECT * FROM areas ORDER BY name');
  ok(areas.length === 14, `14 regions (got ${areas.length})`);
  ok(areas.every((a) => /^Regio /.test(a.name_nl) && / Area$/.test(a.name_en) && a.name === a.name_nl), 'every region "Regio X" (NL, = name) / "X Area" (EN)');
  const names = areas.map((a) => a.name_nl.replace('Regio ', '')).sort();
  ok(JSON.stringify(names) === JSON.stringify(['Alkmaar', 'Amsterdam', 'Arnhem', 'Breda', 'Den Haag', 'Eindhoven', 'Groningen', 'Haarlem', 'Leiden', 'Maastricht', 'Nijmegen', 'Rotterdam', 'Utrecht', 'Zwolle']), 'exactly the client\'s 14 regions');
  const hc = areas.find((a) => a.slug === 'haarlem-coast');
  ok(hc && hc.id === HC && hc.name_nl === 'Regio Haarlem' && hc.name_en === 'Haarlem Area', 'Haarlem & Coast kept its id + slug, renamed Regio Haarlem / Haarlem Area');
  ok(areas.find((a) => a.slug === 'brabant-area')?.name_nl === 'Regio Breda' && areas.find((a) => a.slug === 'the-hague-coast')?.name_nl === 'Regio Den Haag', 'Brabant -> Breda, The Hague -> Den Haag (ids kept)');
  ok(areas.filter((a) => a.is_active).map((a) => a.slug).join() === 'haarlem-coast', 'only Regio Haarlem active');
  ok(!areas.some((a) => a.slug === 'twente-area'), 'Twente Area removed');
  ok(areas.every((a) => a.coordinates?.lat && a.coordinates?.lng), 'every region has a centre');
  ok(hc.coordinates.lat === 52.3885317, 'Regio Haarlem centre = the existing Haarlem point');

  const cities = await q(db, 'SELECT c.*, a.slug AS region FROM cities c JOIN areas a ON a.id = c.area_id');
  ok(cities.length > 1500, `nationwide places (${cities.length})`);
  ok(cities.every((c) => c.coordinates?.lat != null && c.coordinates?.lng != null && c.municipality && c.province), 'every place has coordinates, municipality and province');
  ok(cities.every((c) => c.is_active), 'places inserted active (region switch decides)');
  const haarlem = cities.filter((c) => c.region === 'haarlem-coast').map((c) => c.name).sort();
  const client = ['Aerdenhout', 'Bennebroek', 'Bentveld', 'Bloemendaal', 'Driehuis', 'Haarlem', 'Halfweg', 'Heemstede', 'IJmuiden', 'Overveen', 'Santpoort-Noord', 'Santpoort-Zuid', 'Spaarndam', 'Velsen-Zuid', 'Velserbroek', 'Vijfhuizen', 'Vogelenzang', 'Zandvoort', 'Zwanenburg'];
  ok(client.every((n) => haarlem.includes(n)), 'every place of the client\'s Haarlem list is in Regio Haarlem');
  ok(haarlem.length === 20 && haarlem.includes('Velsen-Noord'), `Regio Haarlem = client list + Velsen-Noord (${haarlem.join(', ')})`);
  ok(!haarlem.includes('Hoofddorp') && cities.find((c) => c.name === 'Hoofddorp')?.region === 'amsterdam-area', 'Hoofddorp follows the rule (Regio Amsterdam)');
  for (const name of ['Haarlem', 'Zandvoort', 'Bloemendaal', 'Overveen', 'Heemstede', 'Aerdenhout']) {
    ok(cities.find((c) => c.name === name && c.region === 'haarlem-coast')?.id === id(name), `${name} kept its id`);
  }
  ok(cities.find((c) => c.name === 'IJmuiden')?.id === id('Ijmuiden'), '"Ijmuiden" renamed "IJmuiden", id kept');
  ok(!cities.some((c) => c.name.toLowerCase() === 'lahore'), 'test city Lahore removed');
  ok(cities.find((c) => c.name === 'Amsterdam')?.region === 'amsterdam-area' && cities.find((c) => c.name === 'Zwolle')?.region === 'zwolle-area', 'region cities in their own region');
  ok(!cities.some((c) => /( NH| Gld| NB| gem\.)$/.test(c.name)), 'no BAG suffixes in place names');

  const L = Object.fromEntries((await q(db, 'SELECT l.name, c.name AS city FROM locations l LEFT JOIN cities c ON c.id = l.city_id')).map((r) => [r.name, r.city]));
  ok(L['Tropic (Haarlem, has city)'] === 'Haarlem', 'a location with a city keeps it');
  ok(L['Spoedservice Zwolle (no city)'] === 'Zwolle', 'no-city location in Zwolle -> Zwolle');
  const zuidoost = (await q(db, `SELECT a.slug FROM locations l JOIN cities c ON c.id = l.city_id JOIN areas a ON a.id = c.area_id WHERE l.name LIKE 'De broodzaak%'`))[0]?.slug;
  ok(zuidoost === 'amsterdam-area', `no-city location in Amsterdam Zuidoost -> ${L['De broodzaak Amsterdam (no city)']} (Regio Amsterdam)`);
  ok(L['Cafe de Boom Katwijk (no city)']?.startsWith('Katwijk'), `Katwijk aan Zee location -> ${L['Cafe de Boom Katwijk (no city)']}`);
  ok(L['Santpoort shop (no city)'] === 'Santpoort-Noord' || L['Santpoort shop (no city)'] === 'Santpoort-Zuid', `Santpoort location -> ${L['Santpoort shop (no city)']}`);
  ok(L['Smoke test (no city, no coords)'] == null, 'no coordinates -> stays without a city');
  ok(L['Text coords (no city)'] === 'Bloemendaal', 'coordinates stored as text are read');
  ok(L['Bad coords (no city)'] == null, 'unreadable coordinates -> no city, no error');
  ok(L['Dahba (Lahore)'] == null && L['Memphis (Lahore)'] == null && L['Chai Wala (Lahore)'] == null, 'Lahore locations without a nearby place -> no city');
  ok(L['Lahore-tagged but in Velserbroek'] === 'Velserbroek', 'a Lahore-tagged location in NL gets its real place');
  const prefs = await q(db, 'SELECT c.name FROM lg_customer_preferences p LEFT JOIN cities c ON c.id = p.preferred_city_id ORDER BY c.name');
  ok(prefs.map((p) => p.name).join() === 'Bloemendaal,Haarlem,Haarlem,', 'customer preferences kept (Lahore preference cleared)');
  ok((await q(db, 'SELECT count(*)::int n FROM delivery_areas WHERE center_city_id = $1', [id('Haarlem')]))[0].n === 2, 'delivery areas still centred on Haarlem');
  ok((await q(db, 'SELECT count(*)::int n FROM discover_themes WHERE area_id = $1', [HC]))[0].n === 1, 'Discover theme (251) still on Regio Haarlem');

  // Admin switches Amsterdam on, renames nothing; a re-run must keep that and change nothing else.
  const before = await q(db, 'SELECT count(*)::int n FROM cities');
  await db.query(`UPDATE areas SET is_active = true WHERE slug = 'amsterdam-area'`);
  await db.query(`UPDATE cities SET is_active = false WHERE name = 'Velsen-Noord'`);
  await db.exec(SQL);
  ok(true, '252 re-runs');
  ok((await q(db, 'SELECT count(*)::int n FROM areas'))[0].n === 14, 're-run: still 14 regions');
  ok((await q(db, 'SELECT count(*)::int n FROM cities'))[0].n === before[0].n, 're-run: no duplicate places');
  ok((await q(db, `SELECT string_agg(slug, ',' ORDER BY slug) s FROM areas WHERE is_active`))[0].s === 'amsterdam-area,haarlem-coast', 're-run keeps Admin\'s activation of Amsterdam');
  ok((await q(db, `SELECT is_active FROM cities WHERE name = 'Velsen-Noord'`))[0].is_active === false, 're-run keeps a place Admin switched off');
}

// ── 2. Twente / Lahore still referenced: switched off instead of deleted ────────────────────────────────────────────────────────
{
  const db = await freshDb();
  for (const [aid, name, slug] of AREAS) await db.query('INSERT INTO areas (id, name, slug) VALUES ($1, $2, $3)', [aid, name, slug]);
  for (const [cid, name, lat, lng] of CITIES) await db.query('INSERT INTO cities (id, name, slug, area_id, coordinates) VALUES ($1, $2, lower($2), $3, $4)', [cid, name, HC, JSON.stringify({ lat, lng })]);
  await db.query(`INSERT INTO delivery_areas (name, center_city_id) VALUES ('Lahore zone', $1)`, [id('Lahore')]);
  await db.query(`INSERT INTO discover_themes (area_id, name_nl) VALUES ('df5b4a76-fd4c-4879-aed0-8a5db39c13cb', 'Twente theme')`);
  await db.exec(SQL);
  ok((await q(db, `SELECT is_active FROM cities WHERE name = 'Lahore'`))[0]?.is_active === false, 'referenced Lahore is switched off, not deleted');
  ok((await q(db, `SELECT is_active FROM areas WHERE slug = 'twente-area'`))[0]?.is_active === false, 'Twente referenced by a Discover theme (251) is switched off, not deleted');
}

// ── 3. Empty database: everything inserted ──────────────────────────────────────────────────────────────────────────────────────
{
  const db = await freshDb();
  await db.exec(SQL);
  ok((await q(db, 'SELECT count(*)::int n FROM areas'))[0].n === 14, 'empty DB: 14 regions inserted');
  ok((await q(db, `SELECT string_agg(slug, ',') s FROM areas WHERE is_active`))[0].s === 'haarlem-coast', 'empty DB: only Haarlem active');
}

// ── 4. Optional: the exact read-only copy of the live rows ─────────────────────────────────────────────────────────────────────
if (process.env.LIVE_JSON) {
  const live = JSON.parse(readFileSync(process.env.LIVE_JSON, 'utf8'));
  const db = await freshDb();
  for (const a of live.areas) await db.query('INSERT INTO areas (id, name, slug, is_active, coordinates, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [a.id, a.name, a.slug, a.is_active, a.coordinates ? JSON.stringify(a.coordinates) : null, a.created_at]);
  for (const c of live.cities) await db.query('INSERT INTO cities (id, name, slug, area_id, is_active, coordinates) VALUES ($1,$2,$3,$4,$5,$6)', [c.id, c.name, c.slug, c.area_id, c.is_active, c.coordinates ? JSON.stringify(c.coordinates) : null]);
  for (const l of live.locations) await db.query('INSERT INTO locations (id, name, city_id, coordinates) VALUES ($1,$2,$3,$4)', [l.id, l.name, l.city_id, l.coordinates ? JSON.stringify(l.coordinates) : null]);
  for (const d of live.delivery_areas ?? []) await db.query('INSERT INTO delivery_areas (id, name, center_area_id, center_city_id) VALUES ($1,$2,$3,$4)', [d.id, d.name, d.center_area_id, d.center_city_id]);
  const nullBefore = live.locations.filter((l) => !l.city_id).length;
  await db.exec(SQL);
  const regions = await q(db, `SELECT a.name_nl, a.is_active, count(c.id)::int places FROM areas a LEFT JOIN cities c ON c.area_id = a.id GROUP BY a.id ORDER BY a.name_nl`);
  console.log('\nLive copy: regions'); for (const r of regions) console.log(`  ${r.name_nl.padEnd(18)} ${r.is_active ? 'active  ' : 'inactive'} ${r.places} places`);
  const after = await q(db, `SELECT l.name, c.name city FROM locations l LEFT JOIN cities c ON c.id = l.city_id`);
  const assigned = (await q(db, `SELECT l.id, c.name city FROM locations l JOIN cities c ON c.id = l.city_id`)).filter((r) => !live.locations.find((l) => l.id === r.id)?.city_id);
  console.log(`  locations: ${live.locations.length}; without city before ${nullBefore}, after ${after.filter((l) => !l.city).length}; newly assigned ${assigned.length}: ${assigned.map((a) => `${live.locations.find((l) => l.id === a.id).name} -> ${a.city}`).join('; ')}`);
  const lahore = live.cities.find((c) => c.name === 'Lahore');
  if (lahore) console.log(`  Lahore locations: ${live.locations.filter((l) => l.city_id === lahore.id).map((l) => `${l.name} -> ${after.find((a) => a.name === l.name)?.city ?? 'no city'}`).join('; ')}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
