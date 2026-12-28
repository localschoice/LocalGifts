/**
 * scripts/verify-selected-migration.mjs
 *
 * Runs migration 277 (Selected · Haarlem 30) twice on a throwaway in-memory Postgres (PGlite), then checks: one usable link per
 * business, replacement revokes the old link, expiry, revision match, one reply + one notification per submission, duplicate /
 * conflict handling, the outbox lease and the grants (anon / authenticated cannot read the tables or call the functions).
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const rejects = async (name, promise) => { try { await promise; ok(name, false, '(no error)'); } catch { ok(name, true); } };

const sql = readFileSync(new URL('../db/migrations/277_selected_haarlem.sql', import.meta.url), 'utf8');
const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(sql);
ok('277 applies', true);
await db.exec(sql);
ok('277 reruns cleanly', true);

const h = (c) => c.repeat(64);
const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const future = new Date(Date.now() + 86400000).toISOString();
const past = new Date(Date.now() - 1000).toISOString();

const id1 = (await one('SELECT lg_selected_issue($1,$2,$3,$4,$5,$6) AS id', [h('a'), '01-toujours', 'rev1', future, true, 'staff@example.com'])).id;
ok('issue returns an id', !!id1);
const r1 = (await one('SELECT lg_selected_resolve($1) AS r', [h('a')])).r;
ok('resolve finds the active link', r1?.slug === '01-toujours' && r1?.revision === 'rev1');

await one('SELECT lg_selected_issue($1,$2,$3,$4,$5,$6) AS id', [h('b'), '01-toujours', 'rev1', future, false, 'staff@example.com']);
ok('replacement revokes the old link', (await one('SELECT lg_selected_resolve($1) AS r', [h('a')])).r === null);
ok('new link resolves', (await one('SELECT lg_selected_resolve($1) AS r', [h('b')])).r?.slug === '01-toujours');
ok('only one usable link per business', (await one("SELECT count(*)::int AS n FROM lg_selected_invitations WHERE slug='01-toujours' AND revoked_at IS NULL")).n === 1);
ok('revoked_by recorded', (await one('SELECT revoked_by FROM lg_selected_invitations WHERE token_hash=$1', [h('a')])).revoked_by === 'staff@example.com');

await one('SELECT lg_selected_issue($1,$2,$3,$4,$5,$6) AS id', [h('c'), '09-olala-chocola', 'rev9', past, false, null]);
ok('expired link does not resolve', (await one('SELECT lg_selected_resolve($1) AS r', [h('c')])).r === null);

const submit = async (token, rev, key, payload) => (await one('SELECT lg_selected_submit($1,$2,$3,$4::jsonb) AS r', [token, rev, key, JSON.stringify(payload)])).r;
const p = { kind: 'callback', phone: '0612345678' };
const s1 = await submit(h('b'), 'rev1', 'key-aaaaaaaaaaaaaaaa', p);
ok('first submission saved', s1.status === 'saved' && !!s1.id);
const s2 = await submit(h('b'), 'rev1', 'key-aaaaaaaaaaaaaaaa', p);
ok('same key + same payload is a duplicate with the original id', s2.status === 'duplicate' && s2.id === s1.id);
const s3 = await submit(h('b'), 'rev1', 'key-aaaaaaaaaaaaaaaa', { ...p, phone: '0687654321' });
ok('same key + other payload is a conflict', s3.status === 'conflict');
ok('stale revision is inactive', (await submit(h('b'), 'rev0', 'key-bbbbbbbbbbbbbbbb', p)).status === 'inactive');
ok('revoked link is inactive', (await submit(h('a'), 'rev1', 'key-cccccccccccccccc', p)).status === 'inactive');
ok('expired link is inactive', (await submit(h('c'), 'rev9', 'key-dddddddddddddddd', p)).status === 'inactive');
ok('unknown link is inactive', (await submit(h('f'), 'rev1', 'key-eeeeeeeeeeeeeeee', p)).status === 'inactive');
ok('exactly one reply stored', (await one('SELECT count(*)::int AS n FROM lg_selected_responses')).n === 1);
ok('exactly one notification queued', (await one('SELECT count(*)::int AS n FROM lg_selected_outbox')).n === 1);
ok('reply status starts as new', (await one('SELECT status FROM lg_selected_responses')).status === 'new');

const claim1 = (await db.query('SELECT * FROM lg_selected_claim_outbox(10, 120)')).rows;
ok('claim leases the due notification', claim1.length === 1 && claim1[0].attempts === 1 && !!claim1[0].lease_until);
ok('a leased notification is not claimed twice', (await db.query('SELECT * FROM lg_selected_claim_outbox(10, 120)')).rows.length === 0);
await db.query("UPDATE lg_selected_outbox SET lease_until = now() - interval '1 second'");
ok('an expired lease can be claimed again (retry)', (await db.query('SELECT * FROM lg_selected_claim_outbox(10, 120)')).rows[0]?.attempts === 2);
await db.query('UPDATE lg_selected_outbox SET sent_at = now(), lease_until = NULL');
await db.query("UPDATE lg_selected_outbox SET lease_until = now() - interval '1 second'");
ok('a sent notification is never claimed', (await db.query('SELECT * FROM lg_selected_claim_outbox(10, 120)')).rows.length === 0);

await rejects('reply status outside the list is refused', db.query("UPDATE lg_selected_responses SET status = 'approved'"));
await rejects('token hash must be 64 hex', db.query("INSERT INTO lg_selected_invitations (token_hash, slug, revision, expires_at) VALUES ('nothex', 'x', 'r', now())"));

const grant = async (role, q) => (await one(q.replace('$ROLE', role))).v;
for (const role of ['anon', 'authenticated']) {
  for (const t of ['lg_selected_invitations', 'lg_selected_responses', 'lg_selected_outbox']) {
    ok(`${role} cannot read ${t}`, (await grant(role, `SELECT has_table_privilege('$ROLE', '${t}', 'SELECT') AS v`)) === false);
  }
  for (const f of ['lg_selected_issue(text,text,text,timestamptz,boolean,text)', 'lg_selected_resolve(text)', 'lg_selected_submit(text,text,text,jsonb)', 'lg_selected_claim_outbox(integer,integer)']) {
    ok(`${role} cannot call ${f.split('(')[0]}`, (await grant(role, `SELECT has_function_privilege('$ROLE', '${f}', 'EXECUTE') AS v`)) === false);
  }
}
ok('service_role can call submit', (await one("SELECT has_function_privilege('service_role', 'lg_selected_submit(text,text,text,jsonb)', 'EXECUTE') AS v")).v === true);
ok('RLS on for all three tables', (await one("SELECT count(*)::int AS n FROM pg_class WHERE relname LIKE 'lg_selected_%' AND relkind = 'r' AND relrowsecurity")).n === 3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
