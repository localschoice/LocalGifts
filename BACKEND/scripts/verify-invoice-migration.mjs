/**
 * scripts/verify-invoice-migration.mjs
 *
 * Runs migration 209 on a throwaway in-memory Postgres (PGlite) with a minimal copy of lg_billing_invoices. Nothing here can reach a real
 * database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-invoice-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };

const sql = readFileSync(new URL('../db/migrations/209_lg_billing_invoice_idempotency.sql', import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE lg_billing_invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subscription_id uuid NOT NULL DEFAULT gen_random_uuid(), partner_id uuid NOT NULL DEFAULT gen_random_uuid(),
    amount_cents integer NOT NULL DEFAULT 9900, status text NOT NULL DEFAULT 'paid', mollie_payment_id text
  );
  ALTER TABLE lg_billing_invoices ENABLE ROW LEVEL SECURITY;
  CREATE INDEX idx_lg_billing_invoices_mollie_payment ON lg_billing_invoices (mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;
`;
const indexes = async (db) => (await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'lg_billing_invoices'`)).rows.map((r) => r.indexname);

// Clean table
{
  const db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(`INSERT INTO lg_billing_invoices (mollie_payment_id) VALUES ('tr_1'), ('tr_2'), (NULL), (NULL)`);
  await db.exec(sql);
  ok('applies on a clean table', true);
  await db.exec(sql);
  ok('reruns cleanly (idempotent)', true);

  const names = await indexes(db);
  ok('unique index exists', names.includes('uq_lg_billing_invoices_mollie_payment'));
  ok('the old plain index is gone', !names.includes('idx_lg_billing_invoices_mollie_payment'));

  let code = null;
  try { await db.exec(`INSERT INTO lg_billing_invoices (mollie_payment_id) VALUES ('tr_1')`); } catch (e) { code = e.code; }
  ok('a second row for a payment is refused with 23505, the code recordInvoice handles', code === '23505', String(code));

  await db.exec(`INSERT INTO lg_billing_invoices (mollie_payment_id) VALUES (NULL), ('tr_3')`);
  ok('rows without a payment id are not limited, and new payments insert', true);
  ok('existing rows are untouched', Number((await db.query(`SELECT count(*) n FROM lg_billing_invoices`)).rows[0].n) === 6);

  const rls = (await db.query(`SELECT relrowsecurity FROM pg_class WHERE relname = 'lg_billing_invoices'`)).rows[0].relrowsecurity;
  ok('RLS stays on', rls === true);
  const grants = await db.query(`SELECT grantee FROM information_schema.role_table_grants WHERE table_name = 'lg_billing_invoices' AND grantee IN ('anon', 'authenticated')`);
  ok('no grant for anon or authenticated', grants.rows.length === 0);
  await db.close();
}

// Existing duplicates: stop with a clear message, change nothing
{
  const db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(`INSERT INTO lg_billing_invoices (mollie_payment_id, status) VALUES ('tr_1', 'paid'), ('tr_1', 'paid'), ('tr_1', 'failed'), ('tr_2', 'paid'), ('tr_2', 'paid'), ('tr_3', 'paid'), (NULL, 'paid')`);
  let message = null;
  try { await db.exec(sql); } catch (e) { message = e.message; }
  ok('stops on duplicates', !!message);
  ok('the message counts payments and surplus rows', /migration 209 stopped: 2 Mollie payment\(s\).*\(3 surplus row\(s\)\)/.test(message ?? ''), message);
  ok('the message says nothing changed', /Nothing was changed/.test(message ?? ''));

  await db.exec('ROLLBACK').catch(() => {});
  const names = await indexes(db);
  ok('no unique index was left behind', !names.includes('uq_lg_billing_invoices_mollie_payment'));
  ok('the old index is still there', names.includes('idx_lg_billing_invoices_mollie_payment'));
  ok('every row is still there', Number((await db.query(`SELECT count(*) n FROM lg_billing_invoices`)).rows[0].n) === 7);

  await db.exec(`DELETE FROM lg_billing_invoices WHERE id NOT IN (SELECT DISTINCT ON (mollie_payment_id) id FROM lg_billing_invoices ORDER BY mollie_payment_id)`);
  await db.exec(sql);
  ok('applies once the duplicates are resolved', (await indexes(db)).includes('uq_lg_billing_invoices_mollie_payment'));
  await db.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
