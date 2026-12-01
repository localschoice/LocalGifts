/**
 * scripts/verify-invites-migration.mjs
 *
 * Runs migration 263 (Wishlist, which 264 depends on) and then 264 (Invite V2) twice on a throwaway in-memory Postgres (PGlite), and
 * checks the tables, constraints, the format-library seed (nine featured moments, an edited row survives a rerun), the RSVP rules, the
 * per-invitation Wishlist link rules (one active link, revoked links frozen), RLS and grants. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-invites-migration.mjs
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
const read = (f) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE likes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (customer_id, entity_type, entity_id)
  );
  CREATE TABLE lg_cms_content (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL, locale text NOT NULL, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (key, locale));
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(read('263_wishlist.sql'));
const m264 = read('264_invites.sql');
await db.exec(m264);
ok('264 applies after 263', true);

const one = async (q, p) => (await db.query(q, p)).rows[0];
const count = async (q, p) => Number((await one(q, p)).n);

ok('format library seeded', (await count('SELECT count(*) n FROM lg_invite_formats')) >= 9);
const featured = (await db.query('SELECT label_nl FROM lg_invite_formats WHERE featured ORDER BY sort_order')).rows.map((r) => r.label_nl);
ok('the nine featured moments in the brief order', JSON.stringify(featured) === JSON.stringify(['Verjaardag', 'Samen tafelen', 'Samen eropuit', 'Feest & borrel', 'Jubileum', 'Liefde', 'Mijlpaal', 'Feestdagen', 'Zomaar samen']), JSON.stringify(featured));
ok('lines are jsonb arrays', (await one(`SELECT jsonb_typeof(lines_nl) t FROM lg_invite_formats WHERE key = 'verjaardag'`)).t === 'array');
ok('apostrophes survive the seed', (await one(`SELECT lines_en->0->>'text' t FROM lg_invite_formats WHERE key = 'verjaardag'`)).t === "YOU'RE INVITED");

await db.query(`UPDATE lg_invite_formats SET message_nl = 'Door Admin aangepast' WHERE key = 'liefde'`);
const before = await count('SELECT count(*) n FROM lg_invite_formats');
await db.exec(m264);
ok('264 reruns cleanly (idempotent)', true);
ok('rerun keeps an edited format row', (await one(`SELECT message_nl m FROM lg_invite_formats WHERE key = 'liefde'`)).m === 'Door Admin aangepast');
ok('rerun adds no duplicate formats', (await count('SELECT count(*) n FROM lg_invite_formats')) === before);

const cust = (await one('SELECT gen_random_uuid() id')).id;
const tok = (c) => c.repeat(43);
const inv = (await one(`INSERT INTO lg_invitations (customer_id, token, title, front) VALUES ($1, $2, 'Verjaardag Bas', '{"mode":"color"}') RETURNING *`, [cust, tok('a')]));
ok('defaults: active, RSVP off, guests off, nl', inv.status === 'active' && inv.rsvp_enabled === false && inv.rsvp_allow_guests === false && inv.locale === 'nl');
await rejects('short token refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title) VALUES ($1, 'short', 'x')`, [cust]));
await rejects('duplicate token refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title) VALUES ($1, $2, 'x')`, [cust, tok('a')]));
await rejects('empty title refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title) VALUES ($1, $2, '')`, [cust, tok('b')]));
await rejects('bad time refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title, start_time) VALUES ($1, $2, 'x', '25:00')`, [cust, tok('c')]));
await rejects('unknown status refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title, status) VALUES ($1, $2, 'x', 'deleted')`, [cust, tok('d')]));

const hash = (c) => c.repeat(64);
await db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status) VALUES ($1, $2, 'Sophie', 'yes')`, [inv.id, hash('1')]);
ok('response with guests default 1', (await one('SELECT guests FROM lg_invitation_responses')).guests === 1);
await rejects('duplicate edit token hash refused', db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status) VALUES ($1, $2, 'B', 'no')`, [inv.id, hash('1')]));
await rejects('empty name refused', db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status) VALUES ($1, $2, '', 'no')`, [inv.id, hash('2')]));
await rejects('unknown answer refused', db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status) VALUES ($1, $2, 'B', 'later')`, [inv.id, hash('3')]));
await rejects('more than 20 people refused', db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status, guests) VALUES ($1, $2, 'B', 'yes', 21)`, [inv.id, hash('4')]));
await rejects('note over 250 refused', db.query(`INSERT INTO lg_invitation_responses (invitation_id, edit_token_hash, name, status, note) VALUES ($1, $2, 'B', 'yes', $3)`, [inv.id, hash('5'), 'x'.repeat(251)]));

const wl = (await one('INSERT INTO lg_wishlists (customer_id) VALUES ($1) RETURNING id', [cust])).id;
const share = (await one('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2) RETURNING id', [wl, tok('s')])).id;
const link = (await one('INSERT INTO lg_invitation_wishlist_links (invitation_id, wishlist_id, share_id, token) VALUES ($1, $2, $3, $4) RETURNING id', [inv.id, wl, share, tok('l')])).id;
await rejects('one active Wishlist link per invitation', db.query('INSERT INTO lg_invitation_wishlist_links (invitation_id, wishlist_id, share_id, token) VALUES ($1, $2, $3, $4)', [inv.id, wl, share, tok('m')]));
await rejects('link token is immutable', db.query('UPDATE lg_invitation_wishlist_links SET token = $1 WHERE id = $2', [tok('n'), link]), 'immutable');
await db.query('UPDATE lg_invitation_wishlist_links SET revoked_at = now() WHERE id = $1', [link]);
await rejects('a revoked link cannot be revived', db.query('UPDATE lg_invitation_wishlist_links SET revoked_at = NULL WHERE id = $1', [link]), 'immutable');
await db.query('INSERT INTO lg_invitation_wishlist_links (invitation_id, wishlist_id, share_id, token) VALUES ($1, $2, $3, $4)', [inv.id, wl, share, tok('o')]);
ok('re-enabling creates a new link next to the revoked one', (await count('SELECT count(*) n FROM lg_invitation_wishlist_links WHERE invitation_id = $1', [inv.id])) === 2);

await db.query('DELETE FROM lg_invitations WHERE id = $1', [inv.id]);
ok('deleting an invitation removes its responses and links', (await count('SELECT count(*) n FROM lg_invitation_responses')) === 0 && (await count('SELECT count(*) n FROM lg_invitation_wishlist_links')) === 0);

for (const t of ['lg_invite_formats', 'lg_invitations', 'lg_invitation_responses', 'lg_invitation_wishlist_links']) {
  ok(`${t}: RLS on`, (await one('SELECT relrowsecurity r FROM pg_class WHERE relname = $1', [t])).r === true);
  ok(`${t}: no anon access`, (await one(`SELECT has_table_privilege('anon', $1, 'SELECT') p`, [t])).p === false);
  ok(`${t}: service role access`, (await one(`SELECT has_table_privilege('service_role', $1, 'INSERT') p`, [t])).p === true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
