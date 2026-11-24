/**
 * scripts/verify-redemption-migration.mjs
 *
 * Runs migrations 210 (lg_commit_redemption) and 211 (chargeback lock value) on a throwaway in-memory Postgres (PGlite) with minimal copies of gift_instances and
 * gift_redemptions. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-redemption-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };

const sql = readFileSync(new URL('../db/migrations/210_lg_commit_redemption.sql', import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE locations (id uuid PRIMARY KEY);
  CREATE TABLE partner_members (id uuid PRIMARY KEY);
  CREATE TABLE gift_instances (id uuid PRIMARY KEY, status text NOT NULL, balance_cents integer, refund_lock text);
  CREATE TABLE gift_redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    gift_instance_id uuid NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
    location_id uuid NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
    staff_partner_member_id uuid REFERENCES partner_members(id) ON DELETE SET NULL,
    amount_cents int, balance_before_cents int, balance_after_cents int,
    result text NOT NULL CHECK (result IN ('success','rejected')), reject_reason text, device text,
    redeemed_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO locations VALUES ('00000000-0000-0000-0000-00000000000a');
  INSERT INTO gift_instances VALUES
    ('00000000-0000-0000-0000-000000000001', 'delivered', 5000, NULL),
    ('00000000-0000-0000-0000-000000000002', 'delivered', NULL, NULL),
    ('00000000-0000-0000-0000-000000000003', 'delivered', 5000, 'pending');
`);
await db.exec(sql);
ok('applies', true);
await db.exec(sql);
ok('reruns cleanly (CREATE OR REPLACE)', true);

const LOC = '00000000-0000-0000-0000-00000000000a';
const call = async (id, expStatus, expBal, newStatus, newBal, amount) =>
  (await db.query(`SELECT lg_commit_redemption($1,$2,$3,$4,$5,$6,$7,$8) AS r`, [id, expStatus, expBal, newStatus, newBal, LOC, amount, 'test'])).rows[0].r;
const inst = async (id) => (await db.query(`SELECT status, balance_cents FROM gift_instances WHERE id = $1`, [id])).rows[0];
const ledger = async (id) => (await db.query(`SELECT * FROM gift_redemptions WHERE gift_instance_id = $1 ORDER BY redeemed_at`, [id])).rows;

const V = '00000000-0000-0000-0000-000000000001';
ok('Value: commit returns true', (await call(V, 'delivered', 5000, 'partially_redeemed', 3200, 1800)) === true);
ok('Value: balance and status moved', JSON.stringify(await inst(V)) === JSON.stringify({ status: 'partially_redeemed', balance_cents: 3200 }));
const l1 = await ledger(V);
ok('Value: exactly one success row with before/after', l1.length === 1 && l1[0].result === 'success' && l1[0].amount_cents === 1800 && l1[0].balance_before_cents === 5000 && l1[0].balance_after_cents === 3200);

ok('stale balance: returns false', (await call(V, 'partially_redeemed', 5000, 'redeemed', 0, 5000)) === false);
ok('stale balance: nothing written', (await inst(V)).balance_cents === 3200 && (await ledger(V)).length === 1);
ok('stale status: returns false', (await call(V, 'delivered', 3200, 'redeemed', 0, 3200)) === false);

const O = '00000000-0000-0000-0000-000000000002';
ok('Offer (NULL balance): commit returns true', (await call(O, 'delivered', null, 'redeemed', null, 2500)) === true);
ok('Offer: second commit returns false', (await call(O, 'delivered', null, 'redeemed', null, 2500)) === false);
ok('Offer: one ledger row', (await ledger(O)).length === 1);

const R = '00000000-0000-0000-0000-000000000003';
ok('refund-locked: returns false', (await call(R, 'delivered', 5000, 'redeemed', 0, 5000)) === false);
ok('refund-locked: untouched', (await inst(R)).balance_cents === 5000 && (await ledger(R)).length === 0);

// Atomicity: if the ledger insert fails (here: unknown location, FK violation), the balance update rolls back with it.
let threw = false;
try {
  await db.query(`SELECT lg_commit_redemption($1,$2,$3,$4,$5,$6,$7,$8)`, [V, 'partially_redeemed', 3200, 'redeemed', 0, '00000000-0000-0000-0000-0000000000ff', 3200, 'test']);
} catch { threw = true; }
ok('ledger insert failure raises an error', threw);
ok('ledger insert failure rolls back the balance update', JSON.stringify(await inst(V)) === JSON.stringify({ status: 'partially_redeemed', balance_cents: 3200 }));

const grants = (await db.query(`SELECT grantee FROM information_schema.routine_privileges WHERE routine_name = 'lg_commit_redemption'`)).rows.map((r) => r.grantee);
ok('only service_role (and the owner) may execute', grants.includes('service_role') && !grants.includes('anon') && !grants.includes('authenticated') && !grants.includes('PUBLIC'), grants.join(','));

// Migration 211: the chargeback lock value, on the real constraint name.
await db.exec(`ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_refund_lock_check CHECK (refund_lock IS NULL OR refund_lock IN ('pending', 'failed'))`);
let refused = false;
try { await db.exec(`UPDATE gift_instances SET refund_lock = 'chargeback' WHERE id = '${O}'`); } catch { refused = true; }
ok('before 211: chargeback lock is refused', refused);
const m211 = readFileSync(new URL('../db/migrations/211_gift_chargeback_lock.sql', import.meta.url), 'utf8');
await db.exec(m211);
await db.exec(m211);
ok('211 applies and reruns', true);
await db.exec(`UPDATE gift_instances SET refund_lock = 'chargeback' WHERE id = '${O}'`);
ok('after 211: chargeback lock is accepted', (await db.query(`SELECT refund_lock FROM gift_instances WHERE id = '${O}'`)).rows[0].refund_lock === 'chargeback');
let stillRefused = false;
try { await db.exec(`UPDATE gift_instances SET refund_lock = 'other' WHERE id = '${O}'`); } catch { stillRefused = true; }
ok('after 211: unknown lock values still refused', stillRefused);
await db.exec(`UPDATE gift_instances SET refund_lock = 'chargeback' WHERE id = '${R}'`);
ok('a chargeback-held Gift cannot be redeemed through the function', (await call(R, 'delivered', 5000, 'redeemed', 0, 5000)) === false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
