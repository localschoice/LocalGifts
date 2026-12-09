/**
 * scripts/verify-mollie-connect-migration.mjs
 *
 * Runs migration 267 (Mollie Connect) twice on a throwaway in-memory Postgres (PGlite) with a minimal copy of the tables it touches, then
 * checks the defaults existing rows get (legacy payments, platform Gifts), the allowed values, one connection per business, the cascade
 * on business delete, RLS and grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-mollie-connect-migration.mjs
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

const sql = readFileSync(new URL('../db/migrations/267_mollie_connect.sql', import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE partners (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
  CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mollie_payment_id text UNIQUE, status text);
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid);
  INSERT INTO payments (mollie_payment_id, status) VALUES ('tr_old', 'paid');
  INSERT INTO gift_instances (payment_id) SELECT id FROM payments;
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(sql);
ok('267 applies', true);
await db.exec(sql);
ok('267 reruns cleanly (idempotent)', true);

const one = async (q, p) => (await db.query(q, p)).rows[0];
ok('existing payments become legacy', (await one(`SELECT mollie_account FROM payments WHERE mollie_payment_id = 'tr_old'`)).mollie_account === 'legacy');
ok('existing Gifts stay in the LocalGifts payout (platform)', (await one('SELECT funds_route FROM gift_instances')).funds_route === 'platform');
await rejects('unknown payment account refused', db.query(`UPDATE payments SET mollie_account = 'other'`), 'payments_mollie_account_check');
await rejects('unknown funds route refused', db.query(`UPDATE gift_instances SET funds_route = 'bank'`), 'gift_instances_funds_route_check');
await rejects('negative application fee refused', db.query('UPDATE payments SET application_fee_cents = -1'), 'check');

const partner = (await one(`INSERT INTO partners (name) VALUES ('Bakkerij') RETURNING id`)).id;
const conn = (await one(`INSERT INTO mollie_connections (partner_id, testmode) VALUES ($1, true) RETURNING id, status, can_receive_payments, methods_enabled`, [partner]));
ok('a connection starts connected, not able to receive payments, no methods', conn.status === 'connected' && conn.can_receive_payments === false && Array.isArray(conn.methods_enabled) && conn.methods_enabled.length === 0);
await rejects('one connection per business', db.query('INSERT INTO mollie_connections (partner_id) VALUES ($1)', [partner]), 'unique');
await rejects('unknown connection status refused', db.query(`UPDATE mollie_connections SET status = 'paused'`), 'check');
await rejects('unknown onboarding status refused', db.query(`UPDATE mollie_connections SET onboarding_status = 'done'`), 'check');
await db.query(`UPDATE payments SET mollie_account = 'connect', mollie_connection_id = $1, application_fee_cents = 199`, [conn.id]);
await db.query(`INSERT INTO mollie_oauth_states (state_hash, partner_id, expires_at) VALUES ('h1', $1, now() + interval '30 minutes')`, [partner]);
await rejects('unknown state flow refused', db.query(`INSERT INTO mollie_oauth_states (state_hash, partner_id, flow, expires_at) VALUES ('h2', $1, 'other', now())`, [partner]), 'check');

await db.query('DELETE FROM partners WHERE id = $1', [partner]);
ok('business delete removes its connection and states', Number((await one('SELECT count(*) n FROM mollie_connections')).n) === 0 && Number((await one('SELECT count(*) n FROM mollie_oauth_states')).n) === 0);
const pay = await one(`SELECT mollie_account, mollie_connection_id, application_fee_cents FROM payments WHERE mollie_payment_id = 'tr_old'`);
ok('the payment keeps its history (account + fee) with the connection link cleared', pay.mollie_account === 'connect' && pay.mollie_connection_id === null && pay.application_fee_cents === 199);

for (const t of ['mollie_connections', 'mollie_oauth_states']) {
  ok(`${t}: RLS on`, (await one(`SELECT relrowsecurity r FROM pg_class WHERE relname = $1`, [t])).r === true);
  const grants = (await db.query(`SELECT grantee, privilege_type FROM information_schema.role_table_grants WHERE table_name = $1`, [t])).rows;
  ok(`${t}: no access for anon / authenticated`, !grants.some((g) => ['anon', 'authenticated'].includes(g.grantee)));
  ok(`${t}: service_role has access`, grants.some((g) => g.grantee === 'service_role' && g.privilege_type === 'SELECT'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
