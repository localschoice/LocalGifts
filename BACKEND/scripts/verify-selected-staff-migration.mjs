/**
 * scripts/verify-selected-staff-migration.mjs
 *
 * Runs migrations 277 + 278 + 279 (Selected · Haarlem 30 staff access, recorded replies, 90-day retention) twice on a throwaway
 * in-memory Postgres (PGlite), then checks: existing admins keep 'all' access, assignments, recorded replies and their limits, the
 * last-interaction rule and the erase function (inactive only / one business now), and the grants. Nothing here can reach a real
 * database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-staff-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const rejects = async (name, promise) => { try { await promise; ok(name, false, '(no error)'); } catch { ok(name, true); } };
const sql = (n) => readFileSync(new URL(`../db/migrations/${n}`, import.meta.url), 'utf8');

const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(`CREATE TABLE admin_users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), scope text NOT NULL DEFAULT 'all', disabled_at timestamptz);
  INSERT INTO admin_users (email, password_hash) VALUES ('owner@example.com', 'x'), ('helper@example.com', 'x');`);
await db.exec(sql('277_selected_haarlem.sql'));
await db.exec(sql('278_selected_offers.sql'));
await db.exec(sql('279_selected_staff_contacts.sql'));
await db.exec(sql('279_selected_staff_contacts.sql'));
ok('279 applies after 277 + 278, and again', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const n = async (q, p = []) => (await one(q, p)).n;
ok('existing admins keep all access', await n("SELECT count(*)::int AS n FROM admin_users WHERE selected_access = 'all'") === 2);
await rejects('selected_access only all / assigned', db.query("UPDATE admin_users SET selected_access = 'some'"));
const helper = (await one("SELECT id FROM admin_users WHERE email = 'helper@example.com'")).id;
await db.query("UPDATE admin_users SET selected_access = 'assigned' WHERE id = $1", [helper]);
await db.query("INSERT INTO lg_selected_assignments (slug, admin_id) VALUES ('09-olala-chocola', $1)", [helper]);
await rejects('one assignment per business and account', db.query("INSERT INTO lg_selected_assignments (slug, admin_id) VALUES ('09-olala-chocola', $1)", [helper]));
await db.query("DELETE FROM admin_users WHERE id = $1", [helper]);
ok('assignments go with the deleted account', await n('SELECT count(*)::int AS n FROM lg_selected_assignments') === 0);

// Recorded replies
const contact = (slug, at, extra = {}) => db.query(
  `INSERT INTO lg_selected_contacts (slug, channel, outcome, contact_name, contact_phone, contact_email, note, occurred_at, recorded_by)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'staff@example.com') RETURNING id`,
  [slug, extra.channel ?? 'phone', extra.outcome ?? 'interested', 'Jan', '0612345678', 'jan@example.com', 'Gebeld', at]);
await rejects('channel is checked', contact('01-toujours', new Date().toISOString(), { channel: 'fax' }));
await rejects('outcome is checked', contact('01-toujours', new Date().toISOString(), { outcome: 'maybe' }));
await rejects('recorded_by is required', db.query("INSERT INTO lg_selected_contacts (slug, channel, outcome, occurred_at, recorded_by) VALUES ('01-toujours','phone','other',now(),NULL)"));

const days = (d) => new Date(Date.now() - d * 86400000).toISOString();
const future = new Date(Date.now() + 86400000).toISOString();
// Toujours: online reply 100 days ago. Hofje: phone call 100 days ago, then a recent call. Jopenkerk: call 100 days ago, recent offer talk.
const inv = (await one(`SELECT lg_selected_issue($1, '01-toujours', 'rev1', $2, false, 'staff') AS id`, ['a'.repeat(64), future])).id;
await db.query(`INSERT INTO lg_selected_responses (invitation_id, revision, request_id, payload, staff_note, created_at)
  VALUES ($1, 'rev1', 'req-1', $2, 'Bel Jan 0612345678', $3)`, [inv, JSON.stringify({ kind: 'callback', name: 'Jan', email: '', phone: '0612345678', time: 'ochtend', comment: '', ideas: [] }), days(100)]);
await contact('02-hofje-zonder-zorgen', days(100));
await contact('02-hofje-zonder-zorgen', days(5));
await contact('03-jopenkerk', days(100));
await db.query("UPDATE lg_selected_offers SET talked_at = $1, talked_by = 'staff' WHERE slug = '03-jopenkerk'", [days(3)]);

const last = async (slug) => (await one('SELECT lg_selected_last_interaction($1) AS t', [slug])).t;
ok('last interaction = newest event', Math.abs(Date.parse(await last('02-hofje-zonder-zorgen')) - Date.parse(days(5))) < 2000);
ok('a call typed in today but held 100 days ago counts at its own date', Math.abs(Date.parse(await last('03-jopenkerk')) - Date.parse(days(3))) < 2000);
ok('offer conversation counts as interaction', Math.abs(Date.parse(await last('03-jopenkerk')) - Date.parse(days(3))) < 2000);
ok('no interaction = null', (await last('30-dc-wash')) === null);

const erase = async (slug, d) => (await one('SELECT lg_selected_erase_contacts($1, $2) AS r', [slug, d])).r;
const r1 = await erase(null, 90);
ok('daily run erases only the inactive business', JSON.stringify(r1) === JSON.stringify({ replies: 1, contacts: 0, businesses: 1 }), JSON.stringify(r1));
const reply = await one('SELECT * FROM lg_selected_responses');
ok('reply contact fields emptied, kind kept', reply.payload.name === '' && reply.payload.phone === '' && reply.payload.time === '' && reply.payload.kind === 'callback');
ok('reply staff note removed and marked erased', reply.staff_note === null && reply.erased_at !== null);
ok('recent businesses untouched', await n('SELECT count(*)::int AS n FROM lg_selected_contacts WHERE erased_at IS NULL AND contact_phone IS NOT NULL') === 3);
const r2 = await erase(null, 90);
ok('second run finds nothing', r2.replies === 0 && r2.contacts === 0 && r2.businesses === 0, JSON.stringify(r2));
const r3 = await erase('02-hofje-zonder-zorgen', null);
ok('erase one business now', r3.contacts === 2 && r3.replies === 0, JSON.stringify(r3));
ok('its contacts emptied', await n("SELECT count(*)::int AS n FROM lg_selected_contacts WHERE slug = '02-hofje-zonder-zorgen' AND (contact_name IS NOT NULL OR contact_phone IS NOT NULL OR contact_email IS NOT NULL OR note IS NOT NULL)") === 0);
ok('other business kept', await n("SELECT count(*)::int AS n FROM lg_selected_contacts WHERE slug = '03-jopenkerk' AND contact_phone IS NOT NULL") === 1);
await rejects('daily run needs a positive day count', erase(null, 0));

// Grants
for (const fn of ['lg_selected_last_interaction(text)', 'lg_selected_erase_contacts(text, integer)']) {
  ok(`anon cannot run ${fn}`, (await one(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS g`)).g === false);
  ok(`service_role can run ${fn}`, (await one(`SELECT has_function_privilege('service_role', 'public.${fn}', 'EXECUTE') AS g`)).g === true);
}
for (const t of ['lg_selected_assignments', 'lg_selected_contacts']) {
  ok(`anon cannot read ${t}`, (await one(`SELECT has_table_privilege('anon', 'public.${t}', 'SELECT') AS g`)).g === false);
  ok(`RLS on ${t}`, (await one('SELECT relrowsecurity AS r FROM pg_class WHERE relname = $1', [t])).r === true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
