/**
 * scripts/verify-gift-invitations-migration.mjs
 *
 * Runs 263 + 264 + 265 (Gift-linked invitations, V9 3 Dec 2026) twice on a throwaway in-memory Postgres (PGlite) with minimal stand-ins for
 * lg_checkout_intents / gift_instances, and checks the new columns, defaults, checks, the one-invitation-per-checkout / per-Gift indexes and
 * that existing standalone invitations keep working. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-gift-invitations-migration.mjs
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
  CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'open');
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), is_gift boolean NOT NULL DEFAULT true);
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(read('263_wishlist.sql'));
await db.exec(read('264_invites.sql'));
const cust = (await db.query('SELECT gen_random_uuid() id')).rows[0].id;
const standalone = (await db.query(`INSERT INTO lg_invitations (customer_id, token, title) VALUES ($1, $2, 'Bestaand') RETURNING id`, [cust, 'a'.repeat(43)])).rows[0].id;

const m265 = read('265_gift_linked_invitations.sql');
await db.exec(m265);
ok('265 applies after 264', true);
await db.exec(m265);
ok('265 reruns cleanly (idempotent)', true);

const one = async (q, p) => (await db.query(q, p)).rows[0];
ok('an existing invitation becomes kind standalone', (await one('SELECT kind FROM lg_invitations WHERE id = $1', [standalone])).kind === 'standalone');

const intent = (await one(`INSERT INTO lg_checkout_intents DEFAULT VALUES RETURNING id`)).id;
const intent2 = (await one(`INSERT INTO lg_checkout_intents DEFAULT VALUES RETURNING id`)).id;
const gi = (await one(`INSERT INTO gift_instances DEFAULT VALUES RETURNING id`)).id;
const gi2 = (await one(`INSERT INTO gift_instances DEFAULT VALUES RETURNING id`)).id;

await db.query(`UPDATE lg_checkout_intents SET card_type = 'invitation', invitation_draft = '{"title":"Etentje"}' WHERE id = $1`, [intent]);
ok('intent stores card type + draft', (await one('SELECT card_type, invitation_draft->>\'title\' t FROM lg_checkout_intents WHERE id = $1', [intent])).t === 'Etentje');
await rejects('unknown card type refused (intent)', db.query(`UPDATE lg_checkout_intents SET card_type = 'poster' WHERE id = $1`, [intent]), 'card_type_check');
await rejects('a non-object draft refused', db.query(`UPDATE lg_checkout_intents SET invitation_draft = '[1]' WHERE id = $1`, [intent]), 'invitation_draft_check');
await rejects('an oversized draft refused', db.query(`UPDATE lg_checkout_intents SET invitation_draft = jsonb_build_object('x', repeat('a', 20001)) WHERE id = $1`, [intent]), 'invitation_draft_check');
await db.query(`UPDATE gift_instances SET card_type = 'invitation' WHERE id = $1`, [gi]);
await rejects('unknown card type refused (Gift)', db.query(`UPDATE gift_instances SET card_type = 'x' WHERE id = $1`, [gi]), 'card_type_check');

const ins = (token, ci, g) => db.query(`INSERT INTO lg_invitations (customer_id, token, title, kind, checkout_intent_id, gift_instance_id) VALUES ($1, $2, 'Etentje', 'gift', $3, $4) RETURNING id`, [cust, token, ci, g]);
await ins('b'.repeat(43), intent, gi);
ok('a Gift-linked invitation is stored', (await one(`SELECT count(*) n FROM lg_invitations WHERE kind = 'gift'`)).n === 1);
await rejects('a second invitation for the same checkout refused', ins('c'.repeat(43), intent, gi2), 'uq_lg_invitations_checkout_intent');
await rejects('a second invitation for the same Gift refused', ins('d'.repeat(43), intent2, gi), 'uq_lg_invitations_gift_instance');
await rejects('unknown kind refused', db.query(`INSERT INTO lg_invitations (customer_id, token, title, kind) VALUES ($1, $2, 'x', 'other')`, [cust, 'e'.repeat(43)]), 'kind_check');
await db.query(`INSERT INTO lg_invitations (customer_id, token, title) VALUES ($1, $2, 'Nog een')`, [cust, 'f'.repeat(43)]);
ok('standalone invitations without links are unlimited', (await one(`SELECT count(*) n FROM lg_invitations WHERE kind = 'standalone'`)).n === 2);

await db.query('DELETE FROM gift_instances WHERE id = $1', [gi]);
ok('deleting the Gift keeps the invitation (link set to null)', (await one(`SELECT gift_instance_id FROM lg_invitations WHERE kind = 'gift'`)).gift_instance_id === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
