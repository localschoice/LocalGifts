/**
 * scripts/verify-redemption-balance-changed-migration.mjs
 *
 * Runs migration 262 on a throwaway in-memory Postgres (PGlite) with a minimal gift_redemptions carrying the check from migration 205.
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-redemption-balance-changed-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const sql = readFileSync(new URL('../db/migrations/262_redemption_balance_changed.sql', import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const db = new PGlite();
await db.exec(`
  CREATE TABLE gift_redemptions (id serial PRIMARY KEY, result text NOT NULL, reject_reason text);
  ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
    CHECK (reject_reason IS NULL OR reject_reason IN ('expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable', 'refund_locked'));
  INSERT INTO gift_redemptions (result, reject_reason) VALUES ('success', NULL), ('rejected', 'refund_locked');
`);
const insert = async (reason) => { try { await db.query('INSERT INTO gift_redemptions (result, reject_reason) VALUES ($1, $2)', ['rejected', reason]); return true; } catch { return false; } };
ok('before 262: balance_changed is refused (the service then falls back to invalid_status)', !(await insert('balance_changed')));
await db.exec(sql);
ok('applies with existing rows', (await db.query('SELECT count(*)::int AS n FROM gift_redemptions')).rows[0].n === 2);
await db.exec(sql);
ok('reruns cleanly', true);
ok('balance_changed accepted', await insert('balance_changed'));
for (const r of ['expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable', 'refund_locked']) ok(`${r} still accepted`, await insert(r));
ok('unknown reason still refused', !(await insert('something_else')));
ok('NULL reason (success) still accepted', await insert(null));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
