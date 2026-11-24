/**
 * scripts/verify-voucher-migrations.mjs
 *
 * Runs migrations 204-206 twice on a throwaway in-memory Postgres (PGlite) with a minimal copy of the tables they touch, then checks the
 * constraints, the freeze trigger, the 206 duplicate guard, RLS and grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-voucher-migrations.mjs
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

const migrations = new URL('../db/migrations/', import.meta.url);
const read = (name) => readFileSync(new URL(name, migrations), 'utf8').replace(/NOTIFY pgrst.*$/m, '');
const FILES = ['204_voucher_gift_fields.sql', '205_voucher_issued_fields.sql', '206_voucher_uniqueness_guards.sql'];

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
  CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), location_id uuid REFERENCES locations(id), type text NOT NULL, price_cents int NOT NULL DEFAULT 100);
  CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE gift_instances (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_id_public text NOT NULL UNIQUE, payment_id uuid REFERENCES payments(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'delivered', balance_cents int, updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE gift_redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_instance_id uuid NOT NULL REFERENCES gift_instances(id), balance_after_cents int,
    result text NOT NULL, reject_reason text
  );
  ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check CHECK (reject_reason IS NULL OR reject_reason IN ('expired'));
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(`INSERT INTO gift_instances (gift_id_public, balance_cents) VALUES ('legacy-1', 2500), ('legacy-2', NULL)`);
const count = async (sql, params) => Number((await db.query(sql, params)).rows[0].n);

for (const f of FILES) await db.exec(read(f));
ok('204-206 apply on a schema with existing Gifts', true);
for (const f of FILES) await db.exec(read(f));
ok('204-206 rerun cleanly (idempotent)', true);

// Existing rows
const legacy = (await db.query(`SELECT * FROM gift_instances WHERE gift_id_public = 'legacy-1'`)).rows[0];
ok('existing Gift got a terms_token', !!legacy.terms_token);
ok('existing Gift keeps NULL gift_code/redemption_token/theme/snapshot', legacy.gift_code === null && legacy.redemption_token === null && legacy.voucher_theme === null && legacy.terms_snapshot === null);
ok('terms_tokens differ between rows', (await count(`SELECT count(DISTINCT terms_token) n FROM gift_instances`)) === 2);

// gifts / locations
const [loc] = (await db.query(`INSERT INTO locations (name) VALUES ('x') RETURNING id`)).rows;
await rejects('t.w.v. of 0 is refused', db.query(`INSERT INTO gifts (location_id, type, reference_value_cents) VALUES ($1, 'offer', 0)`, [loc.id]), 'gifts_reference_value_positive');
await rejects('slogan over 80 characters is refused', db.query(`UPDATE locations SET card_slogan_nl = repeat('a', 81)`), 'locations_card_slogan_length');
await db.query(`UPDATE locations SET card_slogan_nl = repeat('a', 80)`);
ok('80-character slogan is accepted', true);

// Theme / refund_lock / balance
await rejects('unknown voucher_theme is refused', db.query(`INSERT INTO gift_instances (gift_id_public, voucher_theme) VALUES ('t1', 'pink')`), 'voucher_theme_check');
await rejects('unknown refund_lock is refused', db.query(`INSERT INTO gift_instances (gift_id_public, refund_lock) VALUES ('t2', 'done')`), 'refund_lock_check');
await rejects('negative balance is refused', db.query(`UPDATE gift_instances SET balance_cents = -1 WHERE gift_id_public = 'legacy-1'`), 'balance_non_negative');

// Freeze trigger
const [issued] = (await db.query(`INSERT INTO gift_instances (gift_id_public, gift_code, redemption_token, voucher_theme, reference_value_cents, terms_snapshot, terms_snapshot_version, balance_cents)
  VALUES ('LG-AAAAAAAA', 'ABCD2345', 'tok', 'blue', 7900, '{"a":1}', 1, 2500) RETURNING id, terms_token`)).rows;
for (const [col, val] of [['gift_code', `'ZZZZ2345'`], ['redemption_token', `'other'`], ['voucher_theme', `'green'`], ['reference_value_cents', '100'], ['terms_snapshot', `'{"a":2}'`], ['terms_snapshot_version', '2'], ['terms_token', 'gen_random_uuid()']]) {
  await rejects(`${col} cannot change once set`, db.query(`UPDATE gift_instances SET ${col} = ${val} WHERE id = $1`, [issued.id]), 'immutable');
}
await rejects('terms_snapshot cannot be cleared', db.query(`UPDATE gift_instances SET terms_snapshot = NULL WHERE id = $1`, [issued.id]), 'immutable');
await db.query(`UPDATE gift_instances SET status = 'partially_redeemed', balance_cents = 700, refund_lock = 'pending', refund_locked_at = now() WHERE id = $1`, [issued.id]);
ok('ordinary lifecycle updates still work on an issued Gift', true);
await db.query(`UPDATE gift_instances SET status = 'delivered' WHERE gift_id_public = 'legacy-1'`);
ok('a legacy row can still be updated', true);
await db.query(`UPDATE gift_instances SET gift_code = 'QQQQ2345', voucher_theme = 'green' WHERE gift_id_public = 'legacy-2'`);
ok('NULL voucher fields may be filled once', true);

// Uniques
await rejects('duplicate gift_code is refused', db.query(`INSERT INTO gift_instances (gift_id_public, gift_code) VALUES ('t3', 'ABCD2345')`), 'uq_gift_instances_gift_code');
await rejects('duplicate redemption_token is refused', db.query(`INSERT INTO gift_instances (gift_id_public, redemption_token) VALUES ('t4', 'tok')`), 'uq_gift_instances_redemption_token');
const [pay] = (await db.query(`INSERT INTO payments DEFAULT VALUES RETURNING id`)).rows;
await db.query(`INSERT INTO gift_instances (gift_id_public, payment_id) VALUES ('p1', $1)`, [pay.id]);
await rejects('second Gift on one payment is refused', db.query(`INSERT INTO gift_instances (gift_id_public, payment_id) VALUES ('p2', $1)`, [pay.id]), 'uq_gift_instances_payment');
await db.query(`INSERT INTO gift_instances (gift_id_public, payment_id) VALUES ('n1', NULL), ('n2', NULL)`);
ok('NULL payment_id is not limited', true);

// One-time Offer ledger, Value ledger unaffected
await db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, balance_after_cents) VALUES ($1, 'success', NULL)`, [issued.id]);
await rejects('second successful Offer ledger row is refused', db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, balance_after_cents) VALUES ($1, 'success', NULL)`, [issued.id]), 'uq_gift_redemptions_offer_once');
await db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, balance_after_cents) VALUES ($1, 'rejected', NULL), ($1, 'rejected', NULL)`, [issued.id]);
ok('rejected attempts are not limited', true);
await db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, balance_after_cents) VALUES ($1, 'success', 1000), ($1, 'success', 500)`, [issued.id]);
ok('repeated Value redemptions are not limited', true);
await db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, reject_reason) VALUES ($1, 'rejected', 'refund_locked')`, [issued.id]);
ok('refund_locked is an allowed reject_reason', true);
await rejects('unknown reject_reason is still refused', db.query(`INSERT INTO gift_redemptions (gift_instance_id, result, reject_reason) VALUES ($1, 'rejected', 'nope')`, [issued.id]), 'reject_reason_check');

// Refund attempts
await db.query(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents) VALUES ($1, 100)`, [issued.id]);
await rejects('a second open refund attempt is refused', db.query(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents) VALUES ($1, 100)`, [issued.id]), 'uq_gift_refund_attempts_open');
await db.query(`UPDATE gift_refund_attempts SET status = 'failed' WHERE gift_instance_id = $1`, [issued.id]);
await rejects('a failed attempt still counts as open', db.query(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents) VALUES ($1, 100)`, [issued.id]), 'uq_gift_refund_attempts_open');
await db.query(`UPDATE gift_refund_attempts SET status = 'completed' WHERE gift_instance_id = $1`, [issued.id]);
await db.query(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents) VALUES ($1, 100)`, [issued.id]);
ok('a new attempt is allowed once the previous one closed', true);
await rejects('refund attempts keep the Gift from being deleted', db.query(`DELETE FROM gift_instances WHERE id = $1`, [issued.id]));

// RLS + grants
ok('RLS enabled on gift_refund_attempts', (await db.query(`SELECT relrowsecurity r FROM pg_class WHERE relname = 'gift_refund_attempts'`)).rows[0].r === true);
ok('no anon/authenticated grants on gift_refund_attempts', (await count(`SELECT count(*) n FROM information_schema.role_table_grants WHERE table_name = 'gift_refund_attempts' AND grantee IN ('anon', 'authenticated', 'PUBLIC')`)) === 0);
ok('no anon/authenticated policies on gift_refund_attempts', (await count(`SELECT count(*) n FROM pg_policies WHERE tablename = 'gift_refund_attempts'`)) === 0);
ok('trigger function not executable by anon/authenticated', (await db.query(`SELECT has_function_privilege('anon', 'gift_instances_freeze_voucher_fields()', 'EXECUTE') a, has_function_privilege('authenticated', 'gift_instances_freeze_voucher_fields()', 'EXECUTE') b`)).rows.every((r) => !r.a && !r.b));

// 206 guard on data that breaks a rule
const dup = new PGlite();
await dup.exec(SCHEMA);
const [p] = (await dup.query(`INSERT INTO payments DEFAULT VALUES RETURNING id`)).rows;
await dup.query(`INSERT INTO gift_instances (gift_id_public, payment_id) VALUES ('d1', $1), ('d2', $1)`, [p.id]);
const [offer] = (await dup.query(`INSERT INTO gift_instances (gift_id_public) VALUES ('d3') RETURNING id`)).rows;
await dup.query(`INSERT INTO gift_redemptions (gift_instance_id, result) VALUES ($1, 'success'), ($1, 'success')`, [offer.id]);
await dup.exec(read(FILES[0]));
await dup.exec(read(FILES[1]));
ok('204/205 apply despite duplicates', true);
await rejects('206 stops on duplicates with a clear message', dup.exec(read(FILES[2])), '1 payment(s) with more than one Gift, 1 Offer(s)');
await dup.exec('ROLLBACK').catch(() => {});
ok('206 left no index behind', (await dup.query(`SELECT count(*) n FROM pg_indexes WHERE indexname IN ('uq_gift_instances_payment', 'uq_gift_redemptions_offer_once')`)).rows[0].n == 0);
await dup.query(`DELETE FROM gift_instances WHERE gift_id_public = 'd2'`);
await dup.query(`DELETE FROM gift_redemptions WHERE ctid = (SELECT min(ctid) FROM gift_redemptions)`);
await dup.exec(read(FILES[2]));
ok('206 applies once the duplicates are resolved', (await dup.query(`SELECT count(*) n FROM pg_indexes WHERE indexname IN ('uq_gift_instances_payment', 'uq_gift_redemptions_offer_once')`)).rows[0].n == 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
