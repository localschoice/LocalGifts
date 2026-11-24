/**
 * scripts/verify-home-delivery-migration.mjs - migration 227 (Home Delivery) on a throwaway in-memory Postgres (PGlite).
 * Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-home-delivery-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const throws = async (q, p) => { try { await db.query(q, p); return false; } catch { return true; } };
const db = new PGlite();
await db.exec(`
CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text NOT NULL, title_nl text);
CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'delivered');
CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
INSERT INTO locations (id, name) VALUES ('11111111-1111-1111-1111-111111111111', 'Bistro');
INSERT INTO gifts (type, title_nl) VALUES ('offer', 'Menu'), ('value', 'Tegoed');
INSERT INTO gift_instances (id) VALUES ('22222222-2222-2222-2222-222222222222');`);
const sql = readFileSync(new URL('../db/migrations/227_home_delivery.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('227 applies and reruns', true);
ok('existing Gifts: delivery off, nothing else changed', (await db.query("SELECT count(*)::int n FROM gifts WHERE delivery_enabled = false AND allergens_nl IS NULL")).rows[0].n === 2);
ok('settings default off', (await db.query("INSERT INTO lg_delivery_settings (location_id) VALUES ('11111111-1111-1111-1111-111111111111') RETURNING enabled")).rows[0].enabled === false);
ok('notice out of range refused', await throws("UPDATE lg_delivery_settings SET min_notice_hours = 999"));
ok('entitlement needs a real PC4', await throws("INSERT INTO lg_delivery_entitlements (gift_instance_id, location_id, recipient_pc4, snapshot) VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '0123', '{}')"));
await db.query("INSERT INTO lg_delivery_entitlements (gift_instance_id, location_id, recipient_pc4, snapshot) VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '1017', '{}')");
ok('one entitlement per Gift', await throws("INSERT INTO lg_delivery_entitlements (gift_instance_id, location_id, recipient_pc4, snapshot) VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '1018', '{}')"));

const req = (status = 'requested', expires = "now() + interval '15 minutes'") => db.query(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, status, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at)
  VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '${status}', '1017 CJ', '582', '2026-11-21', '17:00', '19:00', '0612345678', ${expires}) RETURNING id`);
const first = (await req()).rows[0].id;
ok('a second active request for the same Gift is refused (double tap)', await throws(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at)
  VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '1017 CJ', '582', '2026-11-21', '17:00', '19:00', '0612345678', now())`));
ok('unknown status refused', await throws(`UPDATE lg_delivery_requests SET status = 'lost' WHERE id = '${first}'`));
// Accept = the service's conditional update: status requested AND expires_at in the future.
const accept = (id) => db.query(`UPDATE lg_delivery_requests SET status = 'confirmed' WHERE id = $1 AND status = 'requested' AND expires_at > now() RETURNING id`, [id]);
ok('accept in time wins', (await accept(first)).rows.length === 1);
await db.query(`UPDATE lg_delivery_requests SET status = 'cancelled' WHERE id = $1`, [first]);
ok('after cancel a new request is allowed (paid Gift stays requestable)', (await req()).rows.length === 1);
const second = (await db.query("SELECT id FROM lg_delivery_requests WHERE status = 'requested'")).rows[0].id;
await db.query(`UPDATE lg_delivery_requests SET expires_at = now() - interval '1 second' WHERE id = $1`, [second]);
ok('late accept after expires_at loses', (await accept(second)).rows.length === 0);
await db.query(`UPDATE lg_delivery_requests SET status = 'expired' WHERE status = 'requested' AND expires_at <= now()`);
ok('expiry job marks it expired', (await db.query(`SELECT status FROM lg_delivery_requests WHERE id = $1`, [second])).rows[0].status === 'expired');
ok('the Gift itself is untouched by cancel / expiry', (await db.query("SELECT status FROM gift_instances")).rows[0].status === 'delivered');
ok('request again after expiry', (await req()).rows.length === 1);
ok('RLS on for the three new tables', (await db.query("SELECT count(*)::int n FROM pg_class WHERE relname IN ('lg_delivery_settings','lg_delivery_entitlements','lg_delivery_requests') AND relrowsecurity")).rows[0].n === 3);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
