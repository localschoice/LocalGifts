/**
 * scripts/verify-selected-visits-migration.mjs
 *
 * Runs migrations 277 + 282 (Selected · Haarlem 30 visits) on a throwaway in-memory Postgres (PGlite), 282 twice, then checks the
 * visit function (new visit, same tab again, inactive links, bad keys, hourly cap), the cascade on link delete and the grants.
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-visits-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const sql = (n) => readFileSync(new URL(`../db/migrations/${n}`, import.meta.url), 'utf8');
const hex = (s) => createHash('sha256').update(s).digest('hex');

const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(sql('277_selected_haarlem.sql'));
await db.exec(sql('282_selected_visits.sql'));
await db.exec(sql('282_selected_visits.sql'));
ok('282 applies after 277, and again', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const link = async (slug, t, extra = '') => (await one(`INSERT INTO lg_selected_invitations (token_hash, slug, revision, expires_at${extra ? ', revoked_at' : ''}) VALUES ($1, $2, 'r1', now() + interval '60 days'${extra ? ', now()' : ''}) RETURNING id`, [hex(t), slug])).id;
const note = async (t, key) => (await one('SELECT lg_selected_note_visit($1, $2) AS r', [hex(t), key])).r;
const count = async (id) => Number((await one('SELECT count(*) AS n FROM lg_selected_visits WHERE invitation_id = $1', [id])).n);

const a = await link('01-toujours', 'a');
const K1 = 'visit-key-0000000001'; const K2 = 'visit-key-0000000002';
ok('new visit counted', (await note('a', K1)) === 'counted');
ok('same tab again only seen', (await note('a', K1)) === 'seen' && (await count(a)) === 1);
ok('other tab is a new visit', (await note('a', K2)) === 'counted' && (await count(a)) === 2);
const row = await one('SELECT first_at < last_at AS moved FROM lg_selected_visits WHERE visit_key = $1', [K1]);
ok('last_at moves on a repeat', row.moved === true);
ok('unknown link inactive', (await note('nope', K1)) === 'inactive');
await link('02-x', 'rev', 'revoked');
ok('revoked link inactive', (await note('rev', K1)) === 'inactive');
await db.query("INSERT INTO lg_selected_invitations (token_hash, slug, revision, expires_at) VALUES ($1, '03-x', 'r1', now() - interval '1 day')", [hex('old')]);
ok('expired link inactive', (await note('old', K1)) === 'inactive');
ok('bad visit key inactive', (await note('a', 'short')) === 'inactive' && (await note('a', "x'; drop table--aaaaaaa")) === 'inactive');

const c = await link('04-cap', 'cap');
for (let i = 0; i < 30; i += 1) await note('cap', `cap-visit-key-${String(i).padStart(6, '0')}`);
ok('30 visits in an hour counted', (await count(c)) === 30);
ok('31st new visit limited', (await note('cap', 'cap-visit-key-999999')) === 'limited' && (await count(c)) === 30);
ok('a known tab still updates when capped', (await note('cap', 'cap-visit-key-000000')) === 'seen');

await db.query('DELETE FROM lg_selected_invitations WHERE id = $1', [a]);
ok('visits go with their link', (await count(a)) === 0);

const rls = await one("SELECT relrowsecurity AS on FROM pg_class WHERE relname = 'lg_selected_visits'");
ok('RLS on', rls.on === true);
for (const role of ['anon', 'authenticated']) {
  ok(`${role} cannot read visits`, (await one("SELECT has_table_privilege($1, 'lg_selected_visits', 'SELECT') AS s", [role])).s === false);
  ok(`${role} cannot call the visit function`, (await one("SELECT has_function_privilege($1, 'lg_selected_note_visit(text, text)', 'EXECUTE') AS s", [role])).s === false);
}
ok('service_role can call it', (await one("SELECT has_function_privilege('service_role', 'lg_selected_note_visit(text, text)', 'EXECUTE') AS s")).s === true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
