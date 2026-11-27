// Migration 246 (Refund & Resend, client spec 26 Nov 2026) on a real Postgres (PGlite), on top of the refund-attempt table of migration 205:
// the resend cooldown column, the Gift service split on refund attempts with its checks, existing rows untouched, and a second run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-refund-resend-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const mig = readFileSync(new URL('../db/migrations/246_refund_resend_rules.sql', import.meta.url), 'utf8');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;

// Migration 205's shape of the two tables.
await db.exec(`
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text, refund_lock text);
  CREATE TABLE gift_refund_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_instance_id uuid NOT NULL REFERENCES gift_instances(id),
    amount_cents int NOT NULL CHECK (amount_cents > 0), status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO gift_instances (id, status) VALUES ('00000000-0000-4000-8000-000000000001', 'delivered');
  INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, status) VALUES ('00000000-0000-4000-8000-000000000001', 5000, 'completed');
`);

await db.exec(mig);
await db.exec(mig); // safe to re-run

const cols = await q(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
  WHERE (table_name = 'gift_instances' AND column_name = 'resend_requested_at') OR (table_name = 'gift_refund_attempts' AND column_name IN ('service_fee_cents', 'retained_service_fee_cents'))`);
const col = (t, c) => cols.find((r) => r.table_name === t && r.column_name === c);
ok(col('gift_instances', 'resend_requested_at')?.data_type === 'timestamp with time zone', 'resend_requested_at timestamptz');
ok(col('gift_refund_attempts', 'service_fee_cents')?.is_nullable === 'NO', 'service_fee_cents NOT NULL');
ok(col('gift_refund_attempts', 'retained_service_fee_cents')?.is_nullable === 'YES', 'retained_service_fee_cents nullable');

const [old] = await q('SELECT service_fee_cents, retained_service_fee_cents FROM gift_refund_attempts');
ok(old.service_fee_cents === 0 && old.retained_service_fee_cents === null, 'an existing attempt reads as no fee returned, retained unknown');

await q(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, status, service_fee_cents, retained_service_fee_cents) VALUES ('00000000-0000-4000-8000-000000000001', 5199, 'pending', 199, 0)`);
ok((await q('SELECT count(*)::int AS n FROM gift_refund_attempts WHERE service_fee_cents = 199'))[0].n === 1, 'a refund with the Gift service fee is stored');
let refused = false;
try { await q(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, service_fee_cents) VALUES ('00000000-0000-4000-8000-000000000001', 100, -1)`); } catch { refused = true; }
ok(refused, 'a negative fee is refused');
refused = false;
try { await q(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, retained_service_fee_cents) VALUES ('00000000-0000-4000-8000-000000000001', 100, -5)`); } catch { refused = true; }
ok(refused, 'a negative retained fee is refused');

// The cooldown compare-and-set the backend runs.
const now = '2026-11-27T10:00:00Z';
const claim = async (previous, at) => (await q(`UPDATE gift_instances SET resend_requested_at = $1 WHERE id = '00000000-0000-4000-8000-000000000001' AND resend_requested_at IS NOT DISTINCT FROM $2 RETURNING id`, [at, previous])).length;
ok(await claim(null, now) === 1, 'first resend claims the slot');
ok(await claim(null, now) === 0, 'a second claim from the same read finds nothing');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
