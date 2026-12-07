/**
 * scripts/verify-receipt-codes-migration.mjs
 *
 * Runs 266 (Gift security, Receipt code for shared Gifts) twice on a throwaway in-memory Postgres (PGlite) with a minimal stand-in for
 * gift_instances, and checks the tables, defaults, checks, the unique token index, the cascade on Gift deletion and the role grants.
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-receipt-codes-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const rejects = async (name, promise, match) => {
  try { await promise; ok(name, false, '(no error)'); } catch (e) { ok(name, !match || String(e.message).includes(match), e.message); }
};
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), delivery_mode text, is_gift boolean NOT NULL DEFAULT true);
`);
const m266 = read('266_gift_receipt_codes.sql');
await db.exec(m266);
ok('266 applies', true);
await db.exec(m266);
ok('266 reruns cleanly (idempotent)', true);

const one = async (q, p) => (await db.query(q, p)).rows[0];
const gi = (await one(`INSERT INTO gift_instances (delivery_mode) VALUES ('share') RETURNING id`)).id;
const gi2 = (await one(`INSERT INTO gift_instances (delivery_mode) VALUES ('share') RETURNING id`)).id;

await db.query(`INSERT INTO gift_receipt_codes (gift_instance_id, code_hash, code_cipher) VALUES ($1, 'h1', 'c1')`, [gi]);
const row = await one('SELECT * FROM gift_receipt_codes WHERE gift_instance_id = $1', [gi]);
ok('defaults: version 1, issued by payment, no failures, not verified / locked', row.version === 1 && row.issued_by === 'payment' && row.failed_attempts === 0 && row.verified_at === null && row.locked_at === null);
await rejects('one code row per Gift', db.query(`INSERT INTO gift_receipt_codes (gift_instance_id, code_hash) VALUES ($1, 'h2')`, [gi]), 'duplicate key');
await rejects('a hash is required', db.query(`INSERT INTO gift_receipt_codes (gift_instance_id, code_hash) VALUES ($1, NULL)`, [gi2]), 'null value');
await rejects('unknown issued_by refused', db.query(`INSERT INTO gift_receipt_codes (gift_instance_id, code_hash, issued_by) VALUES ($1, 'h', 'admin')`, [gi2]), 'issued_by_check');
await rejects('version must be positive', db.query(`UPDATE gift_receipt_codes SET version = 0 WHERE gift_instance_id = $1`, [gi]), 'version_check');
await rejects('failed attempts cannot go negative', db.query(`UPDATE gift_receipt_codes SET failed_attempts = -1 WHERE gift_instance_id = $1`, [gi]), 'failed_attempts_check');
await rejects('a code for an unknown Gift refused', db.query(`INSERT INTO gift_receipt_codes (gift_instance_id, code_hash) VALUES (gen_random_uuid(), 'h')`), 'foreign key');

const ins = (token, exp = "now() + interval '30 days'") => db.query(`INSERT INTO gift_receipt_sessions (gift_instance_id, code_version, token_hash, expires_at) VALUES ($1, 1, $2, ${exp}) RETURNING id`, [gi, token]);
await ins('t1');
await ins('t2');
ok('several device sessions per Gift', (await one('SELECT count(*)::int n FROM gift_receipt_sessions WHERE gift_instance_id = $1', [gi])).n === 2);
await rejects('a device token hash is unique', ins('t1'), 'uq_gift_receipt_sessions_token');
await rejects('a session must end after it starts', ins('t3', "now() - interval '1 day'"), 'gift_receipt_sessions_expiry_check');

await db.query('UPDATE gift_receipt_sessions SET revoked_at = now() WHERE gift_instance_id = $1', [gi]);
ok('New code / claim can revoke all sessions', (await one('SELECT count(*)::int n FROM gift_receipt_sessions WHERE gift_instance_id = $1 AND revoked_at IS NULL', [gi])).n === 0);

const rls = (await db.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('gift_receipt_codes', 'gift_receipt_sessions')`)).rows;
ok('row level security on both tables', rls.length === 2 && rls.every((r) => r.relrowsecurity));
const grants = await one(`SELECT has_table_privilege('anon', 'gift_receipt_codes', 'SELECT') a, has_table_privilege('authenticated', 'gift_receipt_sessions', 'SELECT') b, has_table_privilege('service_role', 'gift_receipt_codes', 'UPDATE') c`);
ok('no access for anon / authenticated, full access for the service role', grants.a === false && grants.b === false && grants.c === true);

await db.query('DELETE FROM gift_instances WHERE id = $1', [gi]);
ok('deleting the Gift removes its code and sessions', (await one('SELECT (SELECT count(*) FROM gift_receipt_codes)::int + (SELECT count(*) FROM gift_receipt_sessions)::int n')).n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
