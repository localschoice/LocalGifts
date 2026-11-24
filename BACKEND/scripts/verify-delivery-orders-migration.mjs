/**
 * scripts/verify-delivery-orders-migration.mjs - migrations 227 + 231 (A4 orders) on a throwaway in-memory Postgres (PGlite).
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-delivery-orders-migration.mjs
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
CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text);
CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'delivered');
CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
INSERT INTO locations (id) VALUES ('11111111-1111-1111-1111-111111111111');
INSERT INTO gift_instances (id) VALUES ('22222222-2222-2222-2222-222222222222');`);
await db.exec(readFileSync(new URL('../db/migrations/227_home_delivery.sql', import.meta.url), 'utf8'));
// an existing 227 request, then 231 (twice)
await db.query(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, status, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at, responded_at)
  VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'cancelled', '1017 CJ', '1', '2026-11-21', '17:00', '19:00', '0612345678', now() - interval '1 hour', now() - interval '50 minutes')`);
const m231 = readFileSync(new URL('../db/migrations/231_delivery_orders_a4.sql', import.meta.url), 'utf8');
await db.exec(m231); await db.exec(m231);
ok('231 applies on top of 227 and reruns', true);
const old = (await db.query("SELECT reference FROM lg_delivery_requests")).rows[0];
ok('existing request got a reference', /^LG-\d{5}$/.test(old.reference));
ok('existing request got its events once (placed + cancelled)', (await db.query('SELECT count(*)::int n FROM lg_delivery_request_events')).rows[0].n === 2);
const ins = (status = 'requested', exp = "now() + interval '15 minutes'") => db.query(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, status, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at, reference)
  VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '${status}', '1017 CJ', '1', '2026-11-21', '17:00', '19:00', '0612345678', ${exp}, 'LG-' || floor(random()*90000+10000)::int) RETURNING id`);
const r = (await ins()).rows[0].id;
ok('new states accepted by the CHECK', !(await throws(`UPDATE lg_delivery_requests SET status = 'preparing' WHERE id = '${r}'`)));
ok('unknown state refused', await throws(`UPDATE lg_delivery_requests SET status = 'lost' WHERE id = '${r}'`));
ok('a preparing order still blocks a second attempt (one active)', await throws(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at) VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '1017 CJ', '1', '2026-11-21', '17:00', '19:00', '0612345678', now())`));
await db.query(`UPDATE lg_delivery_requests SET status = 'on_the_way' WHERE id = '${r}'`);
ok('on_the_way still blocks', await throws(`INSERT INTO lg_delivery_requests (gift_instance_id, location_id, full_postcode, house_number, preferred_date, window_start, window_end, phone, expires_at) VALUES ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '1017 CJ', '1', '2026-11-21', '17:00', '19:00', '0612345678', now())`));
await db.query(`UPDATE lg_delivery_requests SET status = 'delivered' WHERE id = '${r}'`);
ok('delivered frees the Gift for history, Gift itself untouched', (await db.query("SELECT status FROM gift_instances")).rows[0].status === 'delivered');
const ev = (req, s) => db.query(`INSERT INTO lg_delivery_request_events (request_id, gift_instance_id, location_id, actor_type, new_status) VALUES ($1, '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'business', $2)`, [req, s]);
await ev(r, 'delivered');
ok('the same transition is recorded only once (dedup)', await (async () => { try { await ev(r, 'delivered'); return false; } catch { return true; } })());
// accept vs expiry at the exact deadline: server_time < expires_at required
const r2 = (await ins('requested', 'now()')).rows[0].id;
const accept = await db.query(`UPDATE lg_delivery_requests SET status = 'confirmed' WHERE id = $1 AND status = 'requested' AND expires_at > now() RETURNING id`, [r2]);
ok('accept at the exact deadline fails (expiry wins)', accept.rows.length === 0);
const expire = await db.query(`UPDATE lg_delivery_requests SET status = 'expired' WHERE id = $1 AND status = 'requested' AND expires_at <= now() RETURNING id`, [r2]);
ok('expiry wins once', expire.rows.length === 1);
const again = await db.query(`UPDATE lg_delivery_requests SET status = 'expired' WHERE id = $1 AND status = 'requested' AND expires_at <= now() RETURNING id`, [r2]);
ok('a second expiry pass changes nothing', again.rows.length === 0);
ok('RLS on the event log', (await db.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'lg_delivery_request_events'")).rows[0].relrowsecurity === true);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
