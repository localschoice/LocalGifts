/**
 * scripts/verify-tag-mapping-migration.mjs - migration 275 (Shared Tag Mapping V2: Moroccan + Fusion cuisines, switched off) on a
 * throwaway in-memory Postgres (PGlite), after 190 (give3_options). Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-tag-mapping-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8').replace(/NOTIFY[^;]*;/g, '');
const db = new PGlite();

await db.exec(`CREATE TABLE give3_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('relationship','occasion','participant','refine_group','refine_value','cuisine')),
  key text NOT NULL,
  parent_id uuid REFERENCES give3_options(id) ON DELETE RESTRICT,
  label_nl text NOT NULL, label_en text NOT NULL, icon_key text,
  display_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid, updated_by uuid,
  UNIQUE (kind, key),
  CONSTRAINT give3_options_parent_pairing CHECK ((kind IN ('refine_value','cuisine') AND parent_id IS NOT NULL) OR (kind NOT IN ('refine_value','cuisine') AND parent_id IS NULL))
);
INSERT INTO give3_options (kind, key, label_nl, label_en) VALUES ('refine_group', 'interest', 'Interesse', 'Interest');
INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en) SELECT 'refine_value', 'good_food', id, 'Lekker eten', 'Good food' FROM give3_options WHERE key = 'interest';
INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en, display_order, active)
SELECT 'cuisine', v.k, p.id, v.nl, v.en, v.o, v.a FROM give3_options p,
  (VALUES ('italian','Italiaans','Italian',1,true), ('japanese','Japans & sushi','Japanese & Sushi',9,true), ('american','Amerikaans','American',105,false)) AS v(k,nl,en,o,a)
 WHERE p.key = 'good_food';`);

const before = (await db.query(`SELECT key, label_nl, label_en, active, display_order FROM give3_options ORDER BY key`)).rows;
const m = read('275_shared_tag_mapping.sql');
await db.exec(m); await db.exec(m);
ok('275 applies and reruns', true);

const rows = (await db.query(`SELECT o.key, o.label_nl, o.label_en, o.active, o.display_order, p.key AS parent FROM give3_options o
  LEFT JOIN give3_options p ON p.id = o.parent_id WHERE o.kind = 'cuisine'`)).rows;
const by = Object.fromEntries(rows.map((r) => [r.key, r]));
ok('Moroccan added once, switched off, NL/EN labels', rows.filter((r) => r.key === 'moroccan').length === 1 && by.moroccan.active === false && by.moroccan.label_nl === 'Marokkaans' && by.moroccan.label_en === 'Moroccan');
ok('Fusion added once, switched off', rows.filter((r) => r.key === 'fusion').length === 1 && by.fusion.active === false && by.fusion.label_en === 'Fusion');
ok('both under the cuisine parent (good_food)', by.moroccan.parent === 'good_food' && by.fusion.parent === 'good_food');
ok('placed after every existing cuisine', by.moroccan.display_order > 105 && by.fusion.display_order > by.moroccan.display_order);
const after = (await db.query(`SELECT key, label_nl, label_en, active, display_order FROM give3_options WHERE key NOT IN ('moroccan','fusion') ORDER BY key`)).rows;
ok('existing rows unchanged (labels, active, order)', JSON.stringify(before) === JSON.stringify(after));

// a row Admin already created by hand is left alone
const db2 = new PGlite();
await db2.exec(`CREATE TABLE give3_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, key text NOT NULL, parent_id uuid,
  label_nl text NOT NULL, label_en text NOT NULL, display_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, UNIQUE (kind, key));
  INSERT INTO give3_options (kind, key, label_nl, label_en) VALUES ('refine_value','good_food','Lekker eten','Good food');
  INSERT INTO give3_options (kind, key, label_nl, label_en, display_order, active) VALUES ('cuisine','fusion','Fusionkeuken','Fusion cuisine',3,true);`);
await db2.exec(m);
const f = (await db2.query(`SELECT label_nl, active, display_order FROM give3_options WHERE key = 'fusion'`)).rows;
ok('an existing Admin row is not overwritten', f.length === 1 && f[0].label_nl === 'Fusionkeuken' && f[0].active === true && f[0].display_order === 3);

// without the parent row nothing is inserted (no orphan cuisine)
const db3 = new PGlite();
await db3.exec(`CREATE TABLE give3_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, key text NOT NULL, parent_id uuid,
  label_nl text NOT NULL, label_en text NOT NULL, display_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, UNIQUE (kind, key));`);
await db3.exec(m);
ok('no parent -> nothing inserted', Number((await db3.query(`SELECT count(*)::int AS n FROM give3_options`)).rows[0].n) === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
