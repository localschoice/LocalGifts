/**
 * scripts/verify-kids-family-migration.mjs - migration 273 (Kids phase 2: child profiles, child sessions, intents, wishes, places,
 * drafts, Gift assignments) on a throwaway in-memory Postgres (PGlite). Nothing here reaches a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-kids-family-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8').replace(/NOTIFY[^;]*;/g, '');
const rejects = async (sql, params = []) => { try { await db.query(sql, params); return null; } catch (e) { return e.message; } };

const db = new PGlite();
await db.exec(`CREATE TABLE gifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
INSERT INTO gifts (id) VALUES ('00000000-0000-4000-8000-000000000001');
INSERT INTO locations (id) VALUES ('00000000-0000-4000-8000-000000000002');
INSERT INTO gift_instances (id) VALUES ('00000000-0000-4000-8000-000000000003');`);
const m = read('273_kids_family.sql');
await db.exec(m); await db.exec(m);
ok('273 applies and reruns', true);

const tables = (await db.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname LIKE 'lg_child_%' AND relkind = 'r' ORDER BY relname`)).rows;
ok('seven child tables', tables.length === 7);
ok('RLS enabled on every child table', tables.every((t) => t.relrowsecurity === true));
const policies = (await db.query(`SELECT count(*)::int AS n FROM pg_policies WHERE tablename LIKE 'lg_child_%'`)).rows[0].n;
ok('no policies (service role only)', policies === 0);

const P = '00000000-0000-4000-8000-0000000000aa';
const ins = (nick, extra = '') => db.query(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band${extra ? ', birthday_day, birthday_month' : ''}) VALUES ($1, $2, 'fox', '4-6'${extra}) RETURNING id`, [P, nick]);
const c1 = (await ins('Mila')).rows[0].id;
ok('valid profile inserts', !!c1);
ok('empty nickname rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band) VALUES ($1, '  ', 'fox', '4-6')`, [P])));
ok('25-char nickname rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band) VALUES ($1, $2, 'fox', '4-6')`, [P, 'x'.repeat(25)])));
ok('unknown avatar rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band) VALUES ($1, 'A', 'shark', '4-6')`, [P])));
ok('unknown age band rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band) VALUES ($1, 'A', 'fox', '18+')`, [P])));
ok('29 February allowed', !!(await ins('Leap', ', 29, 2')).rows[0].id);
ok('30 February rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band, birthday_day, birthday_month) VALUES ($1, 'A', 'fox', '4-6', 30, 2)`, [P])));
ok('31 April rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band, birthday_day, birthday_month) VALUES ($1, 'A', 'fox', '4-6', 31, 4)`, [P])));
ok('day without month rejected', !!(await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band, birthday_day) VALUES ($1, 'A', 'fox', '4-6', 3)`, [P])));
for (let i = 0; i < 6; i += 1) await ins(`K${i}`);
const capErr = await rejects(`INSERT INTO lg_child_profiles (parent_user_id, nickname, avatar_key, age_band) VALUES ($1, 'Ninth', 'fox', '4-6')`, [P]);
ok('ninth active profile rejected (cap 8)', /child_limit_reached/.test(capErr ?? ''));
await db.query(`UPDATE lg_child_profiles SET deleted_at = now() WHERE nickname = 'K0'`);
ok('a soft-deleted profile frees a slot', !!(await ins('Again')).rows[0].id);
const before = (await db.query(`SELECT updated_at FROM lg_child_profiles WHERE id = $1`, [c1])).rows[0].updated_at;
await new Promise((r) => setTimeout(r, 5));
await db.query(`UPDATE lg_child_profiles SET nickname = 'Mila B' WHERE id = $1`, [c1]);
const after = (await db.query(`SELECT updated_at FROM lg_child_profiles WHERE id = $1`, [c1])).rows[0].updated_at;
ok('updated_at touched on update', after > before);

const hash = 'a'.repeat(64);
const s1 = (await db.query(`INSERT INTO lg_child_sessions (parent_user_id, child_id, token_hash, expires_at) VALUES ($1, $2, $3, now() + interval '12 hours') RETURNING id`, [P, c1, hash])).rows[0].id;
ok('session with a hex hash inserts', !!s1);
ok('duplicate token hash rejected', !!(await rejects(`INSERT INTO lg_child_sessions (parent_user_id, child_id, token_hash, expires_at) VALUES ($1, $2, $3, now())`, [P, c1, hash])));
ok('raw token (not a hash) rejected', !!(await rejects(`INSERT INTO lg_child_sessions (parent_user_id, child_id, token_hash, expires_at) VALUES ($1, $2, 'plain-token', now())`, [P, c1])));
ok('intent with known action inserts', !!(await db.query(`INSERT INTO lg_child_intents (child_session_id, action, expires_at) VALUES ($1, 'exit', now() + interval '15 minutes') RETURNING id`, [s1])).rows[0].id);
ok('unknown intent action rejected', !!(await rejects(`INSERT INTO lg_child_intents (child_session_id, action, expires_at) VALUES ($1, 'buy_now', now())`, [s1])));

const G = '00000000-0000-4000-8000-000000000001'; const L = '00000000-0000-4000-8000-000000000002'; const I = '00000000-0000-4000-8000-000000000003';
await db.query(`INSERT INTO lg_child_wishes (child_id, gift_id) VALUES ($1, $2)`, [c1, G]);
ok('duplicate wish rejected', !!(await rejects(`INSERT INTO lg_child_wishes (child_id, gift_id) VALUES ($1, $2)`, [c1, G])));
await db.query(`INSERT INTO lg_child_places (child_id, location_id) VALUES ($1, $2)`, [c1, L]);
ok('duplicate place rejected', !!(await rejects(`INSERT INTO lg_child_places (child_id, location_id) VALUES ($1, $2)`, [c1, L])));
ok('card text over 300 rejected', !!(await rejects(`INSERT INTO lg_child_drafts (child_id, kind, gift_id, card_text) VALUES ($1, 'surprise', $2, $3)`, [c1, G, 'x'.repeat(301)])));
ok('draft kind card not yet allowed (phase 3)', !!(await rejects(`INSERT INTO lg_child_drafts (child_id, kind, gift_id) VALUES ($1, 'card', $2)`, [c1, G])));
for (let i = 0; i < 30; i += 1) await db.query(`INSERT INTO lg_child_drafts (child_id, kind, gift_id) VALUES ($1, 'surprise', $2)`, [c1, G]);
ok('31st draft rejected (cap 30)', /draft_limit_reached/.test((await rejects(`INSERT INTO lg_child_drafts (child_id, kind, gift_id) VALUES ($1, 'surprise', $2)`, [c1, G])) ?? ''));
ok('draft status defaults to draft', (await db.query(`SELECT DISTINCT status FROM lg_child_drafts`)).rows.map((r) => r.status).join() === 'draft');
await db.query(`INSERT INTO lg_child_gift_assignments (gift_instance_id, child_id, parent_user_id) VALUES ($1, $2, $3)`, [I, c1, P]);
const c2 = (await db.query(`SELECT id FROM lg_child_profiles WHERE nickname = 'Leap'`)).rows[0].id;
ok('one assignment per Gift instance', !!(await rejects(`INSERT INTO lg_child_gift_assignments (gift_instance_id, child_id, parent_user_id) VALUES ($1, $2, $3)`, [I, c2, P])));

await db.query(`DELETE FROM lg_child_profiles WHERE id = $1`, [c1]);
const left = (await db.query(`SELECT (SELECT count(*) FROM lg_child_sessions)::int + (SELECT count(*) FROM lg_child_intents)::int + (SELECT count(*) FROM lg_child_wishes)::int
  + (SELECT count(*) FROM lg_child_places)::int + (SELECT count(*) FROM lg_child_drafts)::int + (SELECT count(*) FROM lg_child_gift_assignments)::int AS n`)).rows[0].n;
ok('a hard delete cascades to every child table', left === 0);
await db.query(`DELETE FROM gift_instances WHERE id = $1`, [I]);
ok('existing tables untouched (gift_instances still deletable)', true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
