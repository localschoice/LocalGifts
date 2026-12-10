/**
 * scripts/verify-voor-jou-migration.mjs
 *
 * Runs migration 268 (Voor jou) twice on a throwaway in-memory Postgres (PGlite) with a minimal copy of the tables it touches, then checks
 * the allowed values, one Q03 answer per Gift, one open consent per business + email, the append-only consent record (also when its
 * consent is deleted), the new nullable redeemer column, RLS and grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-voor-jou-migration.mjs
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

const sql = readFileSync(new URL('../db/migrations/268_voor_jou.sql', import.meta.url), 'utf8');

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE gift_redemptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_instance_id uuid, location_id uuid, result text, redeemed_at timestamptz DEFAULT now());
  INSERT INTO profiles DEFAULT VALUES; INSERT INTO locations DEFAULT VALUES; INSERT INTO gift_instances DEFAULT VALUES; INSERT INTO gift_instances DEFAULT VALUES;
  INSERT INTO gift_redemptions (result) VALUES ('success');
`);
await db.exec(sql);
ok('268 applies', true);
await db.exec(sql);
ok('268 reruns cleanly (idempotent)', true);

const one = async (q) => (await db.query(q)).rows[0];
const { id: cust } = await one('SELECT id FROM profiles');
const { id: loc } = await one('SELECT id FROM locations');
const gifts = (await db.query('SELECT id FROM gift_instances ORDER BY id')).rows.map((r) => r.id);

const old = await one('SELECT verified_redeemer_profile_id FROM gift_redemptions');
ok('existing redemptions stay anonymous', old.verified_redeemer_profile_id === null);

await db.query(`INSERT INTO lg_question_events (customer_id, question_id, event) VALUES ($1, 'Q01', 'shown')`, [cust]);
ok('question event inserts', true);
await rejects('unknown question id refused', db.query(`INSERT INTO lg_question_events (customer_id, question_id, event) VALUES ($1, 'Q09', 'shown')`, [cust]), 'check');
await rejects('unknown event refused', db.query(`INSERT INTO lg_question_events (customer_id, question_id, event) VALUES ($1, 'Q01', 'clicked')`, [cust]), 'check');

await db.query(`INSERT INTO lg_return_feedback (customer_id, location_id, gift_instance_id, would_return, would_give, answer) VALUES ($1,$2,$3,true,true,'positive')`, [cust, loc, gifts[0]]);
ok('Q03 positive (both) inserts', true);
await rejects('second Q03 answer for the same Gift refused', db.query(`INSERT INTO lg_return_feedback (customer_id, location_id, gift_instance_id, answer) VALUES ($1,$2,$3,'maybe')`, [cust, loc, gifts[0]]), 'unique');
await rejects('Maybe with a positive flag refused', db.query(`INSERT INTO lg_return_feedback (customer_id, location_id, gift_instance_id, would_return, answer) VALUES ($1,$2,$3,true,'maybe')`, [cust, loc, gifts[1]]), 'check');
await rejects('positive without a flag refused', db.query(`INSERT INTO lg_return_feedback (customer_id, location_id, gift_instance_id, answer) VALUES ($1,$2,$3,'positive')`, [cust, loc, gifts[1]]), 'check');

const consent = async (email, status = 'pending', unsub = Math.random().toString(36)) => db.query(
  `INSERT INTO lg_contact_consents (customer_id, location_id, email, frequency, status, consent_text_version, consent_text, unsubscribe_token_hash)
   VALUES ($1,$2,$3,'monthly',$4,'nl-2026-12-10','Ja, ik ontvang graag ...',$5) RETURNING id`, [cust, loc, email, status, unsub]);
const { rows: [c1] } = await consent('a@example.com');
ok('pending consent inserts', !!c1.id);
await rejects('second open consent for the same business + email refused', consent('a@example.com', 'active'), 'unique');
await db.query(`UPDATE lg_contact_consents SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1`, [c1.id]);
const { rows: [c2] } = await consent('a@example.com');
ok('new consent allowed after withdrawal', !!c2.id);
await rejects('weekly/monthly/quarterly only', db.query(
  `INSERT INTO lg_contact_consents (location_id, email, frequency, consent_text_version, consent_text, unsubscribe_token_hash) VALUES ($1,'b@example.com','daily','v','t','x1')`, [loc]), 'check');

await db.query(`INSERT INTO lg_contact_consent_events (consent_id, location_id, email, event, frequency, consent_text_version) VALUES ($1,$2,'a@example.com','requested','monthly','nl-2026-12-10')`, [c1.id, loc]);
await rejects('consent record cannot be edited', db.query(`UPDATE lg_contact_consent_events SET event = 'confirmed'`), 'append-only');
await db.query('DELETE FROM lg_contact_consents WHERE id = $1', [c1.id]);
const ev = await one('SELECT consent_id, event FROM lg_contact_consent_events');
ok('consent record kept when its consent row is deleted', ev && ev.consent_id === null && ev.event === 'requested');

await db.query('UPDATE gift_redemptions SET verified_redeemer_profile_id = $1', [cust]);
ok('verified redeemer can be set', (await one('SELECT verified_redeemer_profile_id FROM gift_redemptions')).verified_redeemer_profile_id === cust);

for (const t of ['lg_question_events', 'lg_return_feedback', 'lg_contact_consents', 'lg_contact_consent_events']) {
  const rls = await one(`SELECT relrowsecurity FROM pg_class WHERE relname = '${t}'`);
  ok(`${t}: RLS on`, rls.relrowsecurity === true);
  const g = await one(`SELECT count(*)::int AS n FROM information_schema.role_table_grants WHERE table_name = '${t}' AND grantee IN ('anon','authenticated')`);
  ok(`${t}: no anon/authenticated grants`, g.n === 0);
}

console.log(`\nverify-voor-jou-migration: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
