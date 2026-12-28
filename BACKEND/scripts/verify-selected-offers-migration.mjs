/**
 * scripts/verify-selected-offers-migration.mjs
 *
 * Runs migrations 277 + 278 (Selected · Haarlem 30 personal offers) twice on a throwaway in-memory Postgres (PGlite), then checks:
 * defaults (10/10/5/5, all hidden), the staff steps (edit / talk / publish / hide, stale versions), owner visibility bound to the
 * released link, "Ik heb interesse" (snapshot, one reply + one notification, duplicate / conflict), link replace / revoke / delete
 * hiding the offer, and the grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-selected-offers-migration.mjs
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

const m277 = readFileSync(new URL('../db/migrations/277_selected_haarlem.sql', import.meta.url), 'utf8');
const m278 = readFileSync(new URL('../db/migrations/278_selected_offers.sql', import.meta.url), 'utf8');
const db = new PGlite();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
await db.exec(m277);
await db.exec(m278);
ok('278 applies after 277', true);

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const h = (c) => c.repeat(64);
const future = new Date(Date.now() + 86400000).toISOString();
const past = new Date(Date.now() - 1000).toISOString();
const offer = (slug) => one('SELECT * FROM lg_selected_offers WHERE slug=$1', [slug]);
const change = async (slug, op, version, months = null, link = null) =>
  (await one('SELECT lg_selected_offer_change($1,$2,$3,$4,$5,$6) AS r', [slug, op, version, months, 'staff@example.com', link])).r.status;
const view = async (token, rev) => (await one('SELECT lg_selected_offer_view($1,$2) AS r', [token, rev])).r;
const interest = async (token, rev, key, version) => (await one('SELECT lg_selected_offer_interest($1,$2,$3,$4) AS r', [token, rev, key, version])).r;
const issue = async (token, slug, rev = 'rev1', exp = future, isTest = false) =>
  (await one('SELECT lg_selected_issue($1,$2,$3,$4,$5,$6) AS id', [token, slug, rev, exp, isTest, 'staff@example.com'])).id;

// Defaults
const dist = (await db.query('SELECT months, count(*)::int AS n FROM lg_selected_offers GROUP BY months ORDER BY months')).rows;
ok('30 offers seeded', dist.reduce((a, r) => a + r.n, 0) === 30);
ok('distribution 5 x 3, 5 x 6, 10 x 9, 10 x 12', JSON.stringify(dist.map((r) => [r.months, r.n])) === '[[3,5],[6,5],[9,10],[12,10]]');
ok('Toujours starts at 9 months, Olala at 12', (await offer('01-toujours')).months === 9 && (await offer('09-olala-chocola')).months === 12);
ok('all start hidden and without conversation', (await one('SELECT count(*)::int AS n FROM lg_selected_offers WHERE published_for IS NOT NULL OR talked_at IS NOT NULL')).n === 0);
ok('terms: 9 months = 2475 cents, renewal 9900', JSON.stringify((await one('SELECT lg_selected_offer_terms(9,1) AS t')).t) === JSON.stringify({ months: 9, version: 1, annualCents: 9900, firstYearCents: 2475 }));
ok('terms: 12 months = 0, 3 months = 7425', (await one('SELECT lg_selected_offer_terms(12,1) AS t')).t.firstYearCents === 0 && (await one('SELECT lg_selected_offer_terms(3,1) AS t')).t.firstYearCents === 7425);

// Staff edits a level and reruns the migration: nothing is overwritten.
ok('edit to 6 months', (await change('01-toujours', 'edit', 1, 6)) === 'ok');
await db.exec(m278);
ok('rerun keeps the staff choice', (await offer('01-toujours')).months === 6 && (await offer('01-toujours')).version === 2);
ok('stale version refused', (await change('01-toujours', 'edit', 1, 9)) === 'stale');
ok('invalid months refused', (await change('01-toujours', 'edit', 2, 7)) === 'invalid');
ok('months on a non-edit refused', (await change('01-toujours', 'talk', 2, 9)) === 'invalid');
ok('back to 9 months', (await change('01-toujours', 'edit', 2, 9)) === 'ok');

// Publishing needs a recorded conversation and an active link.
const linkA = await issue(h('a'), '01-toujours');
ok('publish before the conversation is refused', (await change('01-toujours', 'publish', 3, null, linkA)) === 'not_talked');
ok('owner sees nothing yet', (await view(h('a'), 'rev1')) === null);
ok('record conversation', (await change('01-toujours', 'talk', 3)) === 'ok');
ok('conversation stores who', (await offer('01-toujours')).talked_by === 'staff@example.com');
ok('conversation only once', (await change('01-toujours', 'talk', 4)) === 'already_talked');
ok('still hidden after the conversation', (await view(h('a'), 'rev1')) === null);
const linkOther = await issue(h('9'), '09-olala-chocola');
ok('publish with another business\'s link refused', (await change('01-toujours', 'publish', 4, null, linkOther)) === 'no_link');
ok('publish without a link refused', (await change('01-toujours', 'publish', 4, null, null)) === 'invalid');
ok('publish', (await change('01-toujours', 'publish', 4, null, linkA)) === 'ok');
const v1 = await view(h('a'), 'rev1');
ok('owner sees exactly the terms', JSON.stringify(v1) === JSON.stringify({ months: 9, version: 5, requested: false, annualCents: 9900, firstYearCents: 2475 }));
ok('other text revision sees nothing', (await view(h('a'), 'rev0')) === null);
ok('other business still hidden', (await view(h('9'), 'rev1')) === null);
ok('publish twice refused', (await change('01-toujours', 'publish', 5, null, linkA)) === 'already_visible');

// Interest
const i1 = await interest(h('a'), 'rev1', 'int-aaaaaaaaaaaaaaaa', 5);
ok('interest saved', i1.status === 'saved' && !!i1.id);
const row = await one('SELECT payload FROM lg_selected_responses WHERE id=$1', [i1.id]);
ok('reply carries the shown price snapshot', row.payload.kind === 'interest' && row.payload.offer.firstYearCents === 2475 && row.payload.offer.months === 9 && row.payload.offer.version === 5);
ok('one notification queued', (await one('SELECT count(*)::int AS n FROM lg_selected_outbox WHERE response_id=$1', [i1.id])).n === 1);
ok('same key again is a duplicate', (await interest(h('a'), 'rev1', 'int-aaaaaaaaaaaaaaaa', 5)).status === 'duplicate');
ok('new key after interest is a duplicate, no second reply', (await interest(h('a'), 'rev1', 'int-bbbbbbbbbbbbbbbb', 5)).status === 'duplicate'
  && (await one("SELECT count(*)::int AS n FROM lg_selected_responses WHERE payload->>'kind'='interest'")).n === 1);
ok('owner view shows requested', (await view(h('a'), 'rev1')).requested === true);
ok('wrong version is a conflict', (await interest(h('a'), 'rev1', 'int-cccccccccccccccc', 4)).status === 'conflict');
ok('hidden offer of another business is a conflict', (await interest(h('9'), 'rev1', 'int-dddddddddddddddd', 1)).status === 'conflict');
ok('unknown link is inactive', (await interest(h('f'), 'rev1', 'int-eeeeeeeeeeeeeeee', 5)).status === 'inactive');

// Editing hides and resets; the old reply stays.
ok('edit while visible', (await change('01-toujours', 'edit', 5, 12)) === 'ok');
const afterEdit = await offer('01-toujours');
ok('edit hides the offer and clears interest', afterEdit.published_for === null && afterEdit.requested_at === null);
ok('owner sees nothing after edit', (await view(h('a'), 'rev1')) === null);
ok('stale interest after edit is a conflict', (await interest(h('a'), 'rev1', 'int-ffffffffffffffff', 5)).status === 'conflict');
ok('earlier interest reply kept', (await one("SELECT count(*)::int AS n FROM lg_selected_responses WHERE payload->>'kind'='interest'")).n === 1);
ok('conversation kept after edit', !!afterEdit.talked_at);
ok('republish', (await change('01-toujours', 'publish', 6, null, linkA)) === 'ok');
ok('owner sees the new level', (await view(h('a'), 'rev1')).months === 12);
ok('hide', (await change('01-toujours', 'hide', 7)) === 'ok');
ok('hidden after hide', (await view(h('a'), 'rev1')) === null);
ok('hide twice refused', (await change('01-toujours', 'hide', 8)) === 'not_visible');

// Replacing / revoking / deleting the link hides it.
ok('republish for replace test', (await change('01-toujours', 'publish', 8, null, linkA)) === 'ok');
const linkB = await issue(h('b'), '01-toujours');
const afterReplace = await offer('01-toujours');
ok('replacing the link hides the offer', afterReplace.published_for === null && afterReplace.version === 10);
ok('new link sees nothing until released again', (await view(h('b'), 'rev1')) === null);
ok('history records the system revoke', (await one("SELECT actor FROM lg_selected_offer_history WHERE slug='01-toujours' AND version=10")).actor === 'system');
ok('publish on the old (revoked) link refused', (await change('01-toujours', 'publish', 10, null, linkA)) === 'no_link');
ok('publish on the new link', (await change('01-toujours', 'publish', 10, null, linkB)) === 'ok');
await db.query('UPDATE lg_selected_invitations SET revoked_at=now() WHERE id=$1', [linkB]);
ok('revoking the link hides the offer', (await offer('01-toujours')).published_for === null);
const linkT = await issue(h('7'), '01-toujours', 'rev1', future, true);
ok('publish on a test link', (await change('01-toujours', 'publish', 12, null, linkT)) === 'ok');
ok('interest on the test link', (await interest(h('7'), 'rev1', 'int-gggggggggggggggg', 13)).status === 'saved');
await db.query('DELETE FROM lg_selected_invitations WHERE is_test');
const afterDelete = await offer('01-toujours');
ok('deleting test links hides the offer and clears interest', afterDelete.published_for === null && afterDelete.requested_at === null);
const linkE = await issue(h('e'), '09-olala-chocola', 'rev1', past);
ok('expired link cannot be released', (await change('09-olala-chocola', 'talk', 1)) === 'ok' && (await change('09-olala-chocola', 'publish', 2, null, linkE)) === 'no_link');

// History
ok('every staff step is in the history', (await one("SELECT count(*)::int AS n FROM lg_selected_offer_history WHERE slug='01-toujours'")).n === (await offer('01-toujours')).version - 1);

// Grants
for (const role of ['anon', 'authenticated']) {
  await db.exec(`SET ROLE ${role}`);
  await rejects(`${role} cannot read offers`, db.query('SELECT * FROM lg_selected_offers'));
  await rejects(`${role} cannot read history`, db.query('SELECT * FROM lg_selected_offer_history'));
  await rejects(`${role} cannot view an offer`, db.query('SELECT lg_selected_offer_view($1,$2)', [h('a'), 'rev1']));
  await rejects(`${role} cannot change an offer`, db.query("SELECT lg_selected_offer_change('01-toujours','hide',1,null,'x',null)"));
  await rejects(`${role} cannot send interest`, db.query("SELECT lg_selected_offer_interest($1,'rev1','int-hhhhhhhhhhhhhhhh',1)", [h('a')]));
  await db.exec('RESET ROLE');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
