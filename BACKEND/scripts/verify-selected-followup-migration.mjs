/**
 * scripts/verify-selected-followup-migration.mjs
 *
 * Runs migrations 277 + 280 + 281 (Selected · Haarlem 30 follow-up emails) on a throwaway in-memory Postgres (PGlite), 281 twice,
 * then checks the encrypted-token column, the follow-up table's constraints, the one-sending-per-business rule and the grants.
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-followup-migration.mjs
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
await db.exec(sql('281_selected_followups.sql'));
await db.exec(sql('281_selected_followups.sql'));
ok('281 applies after 277 + 280, and again', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
await db.query("INSERT INTO lg_selected_mail (slug, version, \"values\", status) VALUES ('01-toujours', 1, '{}', 'draft')");
const sealed = 'v1.' + 'a'.repeat(16) + '.' + 'b'.repeat(43) + '.' + 'c'.repeat(22);
await db.query("UPDATE lg_selected_mail SET token_enc = $1 WHERE slug = '01-toujours'", [sealed]);
ok('token_enc stores a sealed token', (await one("SELECT token_enc FROM lg_selected_mail WHERE slug = '01-toujours'")).token_enc === sealed);
await rejects('token_enc too short refused', db.query("UPDATE lg_selected_mail SET token_enc = 'x' WHERE slug = '01-toujours'"));

const ins = (over = {}) => {
  const r = { slug: '01-toujours', mail_version: 1, token_hash: hex('t'), recipient: 'a@example.com', subject: 'Nog even', body: 'Tekst', reference: `<r${Math.random()}@x>`, status: 'sending', sent_by: 'staff@example.com', ...over };
  return db.query('INSERT INTO lg_selected_followups (slug, mail_version, token_hash, recipient, subject, body, reference, status, sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
    [r.slug, r.mail_version, r.token_hash, r.recipient, r.subject, r.body, r.reference, r.status, r.sent_by]);
};
const first = (await ins()).rows[0].id;
ok('follow-up row inserted (sending)', !!first);
await rejects('a second sending follow-up for the same business is refused', ins());
await db.query("UPDATE lg_selected_followups SET status = 'sent', finished_at = now() WHERE id = $1", [first]);
ok('after it is settled another can be sent', !!(await ins()).rows[0].id);
await rejects('unknown business version refused (foreign key)', ins({ mail_version: 9, status: 'failed' }));
await rejects('bad status refused', ins({ status: 'queued' }));
await rejects('bad token hash refused', ins({ token_hash: 'nope', status: 'failed' }));
await rejects('empty subject refused', ins({ subject: '', status: 'failed' }));
await rejects('text over 1200 refused', ins({ body: 'x'.repeat(1201), status: 'failed' }));
const dupRef = '<same@x>';
await ins({ reference: dupRef, status: 'failed' });
await rejects('reference unique', ins({ reference: dupRef, status: 'failed' }));

const rls = await one("SELECT relrowsecurity AS on FROM pg_class WHERE relname = 'lg_selected_followups'");
ok('RLS on', rls.on === true);
for (const role of ['anon', 'authenticated']) {
  const g = await one("SELECT has_table_privilege($1, 'lg_selected_followups', 'SELECT') AS s", [role]);
  ok(`${role} cannot read follow-ups`, g.s === false);
}
ok('service_role can write follow-ups', (await one("SELECT has_table_privilege('service_role', 'lg_selected_followups', 'INSERT') AS s")).s === true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
