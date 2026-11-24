/**
 * scripts/verify-gift-drafts-migration.mjs - migration 230 (Task 1 partial Gift drafts) on a throwaway in-memory Postgres (PGlite).
 * Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-gift-drafts-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const works = async (q) => { try { await db.query(q); return true; } catch { return false; } };
const db = new PGlite();
// The live shape of the constrained columns (19 Nov schema): NOT NULL titles/price, positive price, value needs value_cents.
await db.exec(`CREATE TABLE gifts (id serial PRIMARY KEY, type text NOT NULL CHECK (type IN ('value','offer')), status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','paused')),
  title_nl text NOT NULL, title_en text NOT NULL, price_cents int NOT NULL CHECK (price_cents > 0), value_cents int CHECK (value_cents IS NULL OR value_cents > 0),
  CONSTRAINT gifts_value_type_has_value CHECK ((type <> 'value') OR (value_cents IS NOT NULL)));
INSERT INTO gifts (type, status, title_nl, title_en, price_cents, value_cents) VALUES ('value','published','A','A',2500,2500), ('offer','draft','B','B',4000,null);`);
const sql = readFileSync(new URL('../db/migrations/230_gift_partial_drafts.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('230 applies and reruns; existing rows still valid', (await db.query('SELECT count(*)::int n FROM gifts')).rows[0].n === 2);
ok('an Offer draft without title or price is allowed', await works("INSERT INTO gifts (type, status) VALUES ('offer','draft')"));
ok('a Value draft without amount or price is allowed', await works("INSERT INTO gifts (type, status) VALUES ('value','draft')"));
ok('a published Gift without title is refused', !(await works("INSERT INTO gifts (type, status, price_cents) VALUES ('offer','published',100)")));
ok('a published Gift without price is refused', !(await works("INSERT INTO gifts (type, status, title_nl, title_en) VALUES ('offer','published','x','x')")));
ok('a published Value Gift without value is refused', !(await works("INSERT INTO gifts (type, status, title_nl, title_en, price_cents) VALUES ('value','published','x','x',100)")));
ok('an incomplete draft cannot be flipped to published', !(await works("UPDATE gifts SET status='published' WHERE title_nl IS NULL")));
ok('a paused Gift keeps its title (cannot be cleared)', !(await works("UPDATE gifts SET title_nl = NULL WHERE status='published'")));
ok('price must still be positive when given', !(await works("INSERT INTO gifts (type, status, price_cents) VALUES ('offer','draft',0)")));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
