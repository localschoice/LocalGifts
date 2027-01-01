/**
 * scripts/verify-selected-businesses-migration.mjs
 *
 * Runs migrations 277 + 278 + 283 (Selected · Haarlem 30 businesses managed in Admin) on a throwaway in-memory Postgres (PGlite),
 * 283 twice, then checks the save function (new, edit, stale, exists, invalid), the offer row for a new business, removal stopping
 * the link, the table constraints and the grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-businesses-migration.mjs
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
const rejects = async (name, promise) => { try { await promise; ok(name, false, '(no error)'); } catch { ok(name, true); } };
const sql = (n) => readFileSync(new URL(`../db/migrations/${n}`, import.meta.url), 'utf8');
const hex = (s) => createHash('sha256').update(s).digest('hex');

const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(sql('277_selected_haarlem.sql'));
await db.exec(sql('278_selected_offers.sql'));
await db.exec(sql('283_selected_businesses.sql'));
await db.exec(sql('283_selected_businesses.sql'));
ok('283 applies after 277 + 278, and again', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const save = async (slug, version, status = 'active', months = null, replacedBy = null, record = { slug, business: { name: slug } }) =>
  (await one('SELECT lg_selected_business_save($1, $2, $3::jsonb, $4, $5, $6, $7) AS r', [slug, version, JSON.stringify(record), status, replacedBy, 'staff@example.com', months])).r;

let r = await save('31-nieuwe-zaak', 0, 'active', 9);
ok('new business saved as version 1', r.status === 'ok' && r.version === 1);
ok('new business gets its offer row with the chosen level', (await one("SELECT months FROM lg_selected_offers WHERE slug = '31-nieuwe-zaak'"))?.months === 9);
ok('saving as new again: exists', (await save('31-nieuwe-zaak', 0)).status === 'exists');
r = await save('31-nieuwe-zaak', 1, 'active', 12);
ok('edit moves to version 2', r.status === 'ok' && r.version === 2);
ok('an existing offer row keeps its level', (await one("SELECT months FROM lg_selected_offers WHERE slug = '31-nieuwe-zaak'")).months === 9);
ok('stale version refused', (await save('31-nieuwe-zaak', 1)).status === 'stale');
ok('first edit of one of the 30 (no row yet)', (await save('09-olala-chocola', 0)).status === 'ok');
ok('an existing offer of the 30 is not touched', (await one("SELECT months FROM lg_selected_offers WHERE slug = '09-olala-chocola'")).months > 0);

await db.query("INSERT INTO lg_selected_invitations (token_hash, slug, revision, expires_at) VALUES ($1, '09-olala-chocola', 'r1', now() + interval '60 days')", [hex('olala')]);
r = await save('09-olala-chocola', 1, 'removed', null, '32-vervanger');
ok('remove saved', r.status === 'ok' && r.version === 2);
ok('removing stops the current link', (await one("SELECT revoked_at IS NOT NULL AS v, revoked_by FROM lg_selected_invitations WHERE slug = '09-olala-chocola'")).v === true);
ok('replaced_by stored', (await one("SELECT replaced_by, status FROM lg_selected_businesses WHERE slug = '09-olala-chocola'")).replaced_by === '32-vervanger');
ok('restore works', (await save('09-olala-chocola', 2, 'active')).status === 'ok');

ok('bad status invalid', (await save('33-x', 0, 'hidden')).status === 'invalid');
ok('bad offer level invalid', (await save('33-x', 0, 'active', 5)).status === 'invalid');
ok('record slug must match', (await save('33-x', 0, 'active', null, null, { slug: '34-y' })).status === 'invalid');
await rejects('bad slug format refused', save('Nieuwe Zaak', 0, 'active', null, null, { slug: 'Nieuwe Zaak' }));

const rls = await one("SELECT relrowsecurity AS on FROM pg_class WHERE relname = 'lg_selected_businesses'");
ok('RLS on', rls.on === true);
for (const role of ['anon', 'authenticated']) {
  ok(`${role} cannot read businesses`, (await one("SELECT has_table_privilege($1, 'lg_selected_businesses', 'SELECT') AS s", [role])).s === false);
  ok(`${role} cannot call save`, (await one("SELECT has_function_privilege($1, 'lg_selected_business_save(text, integer, jsonb, text, text, text, integer)', 'EXECUTE') AS s", [role])).s === false);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
