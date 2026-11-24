/**
 * scripts/verify-give-step2-migration.mjs - migration 218 (Give Step 2 options) on a throwaway in-memory Postgres (PGlite), with the
 * live give3_options constraints as of 11 Nov 2026. Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-give-step2-migration.mjs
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
CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE give3_preferences (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE);
INSERT INTO give3_preferences (key) VALUES ('all'),('food'),('relax'),('experience'),('physical'),('together'),('sport'),('value'),('creative');
CREATE TABLE give3_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, key text NOT NULL, parent_id uuid REFERENCES give3_options(id) ON DELETE RESTRICT,
  label_nl text NOT NULL, label_en text NOT NULL, icon_key text, display_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid, updated_by uuid, UNIQUE (kind, key),
  CONSTRAINT give3_options_kind_check CHECK (kind = ANY (ARRAY['relationship','occasion','participant','refine_group','refine_value','cuisine'])),
  CONSTRAINT give3_options_parent_pairing CHECK (((kind = ANY (ARRAY['refine_value','cuisine'])) AND parent_id IS NOT NULL) OR ((kind <> ALL (ARRAY['refine_value','cuisine'])) AND parent_id IS NULL)));
INSERT INTO give3_options (kind, key, label_nl, label_en) VALUES ('refine_group','interest','Interesse','Interest');
INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en) SELECT 'refine_value','food', id, 'Lekker eten','Good food' FROM give3_options WHERE key='interest';
INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en) SELECT 'cuisine','italian', id, 'Italiaans','Italian' FROM give3_options WHERE key='food';
`);
const sql = readFileSync(new URL('../db/migrations/218_give_step2_options.sql', import.meta.url), 'utf8').replace(/NOTIFY[^;]*;/, '');
await db.exec(sql);
const snap = async () => JSON.stringify((await db.query(`SELECT (SELECT count(*) FROM give3_options) a, (SELECT count(*) FROM give3_offer_placements) b, (SELECT count(*) FROM give3_interest_offer_groups) c`)).rows);
const first = await snap(); await db.exec(sql);
ok('218 applies and a re-run adds nothing', first === await snap());
const n = async (q) => (await db.query(q)).rows[0].n;
ok('6 Met wie? options', await n(`SELECT count(*)::int n FROM give3_options WHERE kind='who'`) === 6);
ok('4 offer groups A-D', await n(`SELECT count(*)::int n FROM give3_options WHERE kind='offer_group'`) === 4);
ok('27 canonical offerings (unique ids)', await n(`SELECT count(*)::int n FROM give3_options WHERE kind='offer'`) === 27);
ok('28 visible placements (8 A + 6 B + 6 C + 8 D)', await n(`SELECT count(*)::int n FROM give3_offer_placements`) === 28);
const perGroup = (await db.query(`SELECT g.key, count(*)::int n FROM give3_offer_placements p JOIN give3_options g ON g.id = p.group_id GROUP BY g.key ORDER BY g.key`)).rows.map((r) => `${r.key}${r.n}`).join(',');
ok(`placements per group ${perGroup}`, perGroup === 'A8,B6,C6,D8');
ok('Praktische diensten: one id, shown in B and D', await n(`SELECT count(*)::int n FROM give3_offer_placements p JOIN give3_options o ON o.id = p.offer_id WHERE o.key='practical_services'`) === 2);
for (const [k, c] of [['diet', 5], ['environment', 6], ['accessibility', 4], ['facility', 5], ['service', 3]]) ok(`${c} ${k} options`, await n(`SELECT count(*)::int n FROM give3_options WHERE kind='${k}'`) === c);
const map = (await db.query(`SELECT p.key, string_agg(g.key, '' ORDER BY g.key) gs FROM give3_interest_offer_groups m JOIN give3_preferences p ON p.id = m.interest_id JOIN give3_options g ON g.id = m.group_id GROUP BY p.key ORDER BY p.key`)).rows.map((r) => `${r.key}:${r.gs}`).join(' ');
ok(`interest -> groups as in the brief (${map})`, map === 'experience:BC food:A physical:D relax:B sport:C together:ABC value:ABCD');
ok('existing cuisine untouched', await n(`SELECT count(*)::int n FROM give3_options WHERE kind='cuisine'`) === 1);
let refused = false; try { await db.query(`INSERT INTO give3_options (kind, key, label_nl, label_en) VALUES ('offer','x','x','x')`); } catch { refused = true; }
ok('an offering without its group is refused', refused);
const g = (await db.query(`INSERT INTO gifts DEFAULT VALUES RETURNING id`)).rows[0].id;
await db.query(`INSERT INTO gift_give_options (gift_id, option_id) SELECT $1, id FROM give3_options WHERE kind='who' AND key='for_two'`, [g]);
ok('a Gift can carry an option', await n(`SELECT count(*)::int n FROM gift_give_options`) === 1);
await db.query(`DELETE FROM gifts WHERE id = $1`, [g]);
ok('deleting the Gift removes its option links', await n(`SELECT count(*)::int n FROM gift_give_options`) === 0);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
