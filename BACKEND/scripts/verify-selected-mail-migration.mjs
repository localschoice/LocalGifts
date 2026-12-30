/**
 * scripts/verify-selected-mail-migration.mjs
 *
 * Runs migrations 277 + 280 (Selected · Haarlem 30 Mailbeheer) twice on a throwaway in-memory Postgres (PGlite), then checks the
 * draft save with version checks, the one-time claim, the provider answer steps (accepted / sent / failed / unknown), the snapshot
 * kept as exact text, the constraints and the grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-mail-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const rejects = async (name, promise) => { try { await promise; ok(name, false, '(no error)'); } catch { ok(name, true); } };
const sql = (n) => readFileSync(new URL(`../db/migrations/${n}`, import.meta.url), 'utf8');
const hex = (s) => createHash('sha256').update(s).digest('hex');

const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(sql('277_selected_haarlem.sql'));
await db.exec(sql('280_selected_mailbeheer.sql'));
await db.exec(sql('280_selected_mailbeheer.sql'));
ok('280 applies after 277, and again', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const st = async (q, p) => (await one(q, p)).r.status;
const save = (version, values = { subject: 'x' }) => st('SELECT lg_selected_mail_save($1, $2, $3, $4) AS r', ['01-toujours', version, JSON.stringify(values), 'staff@example.com']);
const snapshot = '{"slug":"01-toujours","b":1,"a":2}';
const claimArgs = (version, ref = '<r1@x>') => ['01-toujours', version, JSON.stringify({ subject: 'x', to: 'a@example.com' }), ref, 'a@example.com', false,
  hex('token'), hex(snapshot), snapshot, new Date(Date.now() + 86400000).toISOString(), 'staff@example.com'];
const claim = (version, ref) => st('SELECT lg_selected_mail_claim($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS r', claimArgs(version, ref));
const finish = (version, status, ref = '<r1@x>') => st('SELECT lg_selected_mail_finish($1,$2,$3,$4,$5,$6) AS r', ['01-toujours', version, ref, status, 're_1', null]);
const row = () => one("SELECT * FROM lg_selected_mail WHERE slug = '01-toujours' ORDER BY version DESC LIMIT 1");
const count = async () => (await one('SELECT count(*)::int AS n FROM lg_selected_mail')).n;

ok('first save from version 0', await save(0) === 'ok');
ok('a stale save is refused', await save(0) === 'stale');
ok('saving a draft again moves it to version 2 (one row)', await save(1) === 'ok' && await count() === 1 && (await row()).version === 2);
ok('claim of a stale version is refused', await claim(1) === 'stale');
ok('claim of the latest draft', await claim(2) === 'ok');
ok('a claimed version cannot be claimed twice', await claim(2) === 'busy');
ok('no save while sending', await save(2) === 'busy');
ok('snapshot is stored as exact text', (await row()).snapshot === snapshot);
ok('finish needs the claim reference', await finish(2, 'sent', '<other@x>') === 'stale');
ok('sent needs an accepted answer first', await finish(2, 'sent') === 'not_accepted');
ok('accepted', await finish(2, 'accepted') === 'ok' && (await row()).status === 'sending' && (await row()).accepted_at !== null);
ok('accepted cannot become failed', await finish(2, 'failed') === 'already_accepted');
ok('unknown after acceptance', await finish(2, 'unknown') === 'ok' && (await row()).status === 'unknown');
ok('no save while unknown', await save(2) === 'busy');
ok('unknown can be settled as sent', await finish(2, 'sent') === 'ok' && (await row()).status === 'sent');
ok('finished rows cannot be changed again', await finish(2, 'failed') === 'stale');
ok('saving after a send starts a new version row', await save(2) === 'ok' && await count() === 2 && (await row()).version === 3);
ok('the sent row is kept', (await one("SELECT status FROM lg_selected_mail WHERE version = 2")).status === 'sent');
ok('claim v3', await claim(3, '<r3@x>') === 'ok');
ok('failed send', await finish(3, 'failed', '<r3@x>') === 'ok' && (await row()).status === 'failed');
ok('a failed version can be claimed again', await claim(3, '<r3b@x>') === 'ok');
await rejects('invalid status is refused', db.query("SELECT lg_selected_mail_finish('01-toujours', 3, '<r3b@x>', 'done', null, null)"));
await rejects('status is checked', db.query("UPDATE lg_selected_mail SET status = 'weird'"));
await rejects('a non-draft row needs its send details', db.query("INSERT INTO lg_selected_mail (slug, version, \"values\", status) VALUES ('02-x', 1, '{}', 'sent')"));
await rejects('values must be an object', db.query("INSERT INTO lg_selected_mail (slug, version, \"values\", status) VALUES ('02-x', 1, '[]', 'draft')"));
await rejects('snapshot must be a JSON object', db.query("INSERT INTO lg_selected_mail (slug, version, \"values\", status, snapshot) VALUES ('02-x', 1, '{}', 'draft', 'nope')"));
ok('error text is cut to 300', await (async () => {
  await claim(3, '<r3b@x>');
  await st('SELECT lg_selected_mail_finish($1,$2,$3,$4,$5,$6) AS r', ['01-toujours', 3, '<r3b@x>', 'unknown', null, 'x'.repeat(400)]);
  return (await row()).error.length === 300;
})());

const grants = await db.query(`SELECT grantee, privilege_type FROM information_schema.role_routine_grants WHERE routine_name LIKE 'lg_selected_mail_%'`);
ok('functions only for service_role', grants.rows.length > 0 && grants.rows.every((g) => !['anon', 'authenticated', 'PUBLIC'].includes(g.grantee)));
const tg = await db.query(`SELECT grantee FROM information_schema.role_table_grants WHERE table_name = 'lg_selected_mail' AND grantee IN ('anon','authenticated')`);
ok('table not granted to anon / authenticated', tg.rows.length === 0);
ok('row level security on', (await one("SELECT relrowsecurity AS r FROM pg_class WHERE relname = 'lg_selected_mail'")).r === true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
