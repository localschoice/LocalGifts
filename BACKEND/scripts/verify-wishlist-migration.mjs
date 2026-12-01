/**
 * scripts/verify-wishlist-migration.mjs
 *
 * Runs migration 263 (Likes & Wishlist V3) twice on a throwaway in-memory Postgres (PGlite) with a minimal copy of the tables it touches,
 * then checks the nine-item cap, the Choice / Surprise uniqueness, the atomic replace, the Like written with a wish, the share-token rules,
 * RLS, grants and the CMS label update. Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-wishlist-migration.mjs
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

const sql = readFileSync(new URL('../db/migrations/263_wishlist.sql', import.meta.url), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE likes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL, entity_type text NOT NULL CHECK (entity_type IN ('location', 'deal', 'gift')),
    entity_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), person_name text, occasion_key text, UNIQUE (customer_id, entity_type, entity_id)
  );
  CREATE TABLE lg_cms_content (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL, locale text NOT NULL, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (key, locale));
  INSERT INTO lg_cms_content (key, locale, value) VALUES ('nav.tab.gift', 'nl', 'Mijn Cadeaus'), ('nav.tab.gift', 'en', 'My Gifts');
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(sql);
ok('263 applies', true);
await db.exec(sql);
ok('263 reruns cleanly (idempotent)', true);

const one = async (q, p) => (await db.query(q, p)).rows[0];
const count = async (q, p) => Number((await one(q, p)).n);
const uuid = async () => (await one('SELECT gen_random_uuid() AS id')).id;
const put = async (customer, kind, location, gift, replace = null) => (await one('SELECT lg_wishlist_put($1, $2, $3, $4, $5) AS r', [customer, kind, location, gift, replace])).r;

const me = await uuid();
const other = await uuid();
const locA = await uuid();
const giftA1 = await uuid();
const giftA2 = await uuid();

// Choice identity: one wish per business, the first source Gift is kept and liked
let r = await put(me, 'choice', locA, giftA1);
ok('first Choice wish is added', r.status === 'added' && r.item_id, JSON.stringify(r));
ok('adding a wish likes its source Gift', r.liked_new === true && (await count(`SELECT count(*) n FROM likes WHERE customer_id = $1 AND entity_type = 'gift' AND entity_id = $2`, [me, giftA1])) === 1);
r = await put(me, 'choice', locA, giftA2);
ok('another Choice Gift of the same business is the same wish', r.status === 'exists');
ok('... and does not like the unrelated offer', (await count(`SELECT count(*) n FROM likes WHERE entity_id = $1`, [giftA2])) === 0);
await rejects('direct duplicate Choice insert is refused by the unique index', db.query(
  `INSERT INTO lg_wishlist_items (wishlist_id, kind, location_id, gift_id) SELECT id, 'choice', $2, $3 FROM lg_wishlists WHERE customer_id = $1`, [me, locA, giftA2]), 'uq_lg_wishlist_items_choice');

// Surprise identity: one per Gift id; may coexist with the Choice of the same business
const surprise = await uuid();
r = await put(me, 'surprise', locA, surprise);
ok('a Surprise of the same business coexists with its Choice wish', r.status === 'added');
r = await put(me, 'surprise', locA, surprise);
ok('the same Surprise twice is one wish', r.status === 'exists');
await db.query(`INSERT INTO likes (customer_id, entity_type, entity_id) VALUES ($1, 'gift', $2) ON CONFLICT DO NOTHING`, [me, await uuid()]);
const likedBefore = await uuid();
await db.query(`INSERT INTO likes (customer_id, entity_type, entity_id) VALUES ($1, 'gift', $2)`, [me, likedBefore]);
r = await put(me, 'surprise', locA, likedBefore);
ok('wishing an already liked Gift keeps one Like (liked_new false)', r.status === 'added' && r.liked_new === false && (await count(`SELECT count(*) n FROM likes WHERE entity_id = $1`, [likedBefore])) === 1);

// Fill to nine, the tenth is refused
const ids = [];
while ((await count(`SELECT count(*) n FROM lg_wishlist_items i JOIN lg_wishlists w ON w.id = i.wishlist_id WHERE w.customer_id = $1`, [me])) < 9) {
  const res = await put(me, 'surprise', await uuid(), await uuid());
  ids.push(res.item_id);
}
ok('nine wishes stored', (await count(`SELECT count(*) n FROM lg_wishlist_items i JOIN lg_wishlists w ON w.id = i.wishlist_id WHERE w.customer_id = $1`, [me])) === 9);
const tenthGift = await uuid();
r = await put(me, 'surprise', await uuid(), tenthGift);
ok('a tenth distinct wish returns full', r.status === 'full');
ok('... and likes nothing', (await count(`SELECT count(*) n FROM likes WHERE entity_id = $1`, [tenthGift])) === 0);
await rejects('a tenth row inserted directly is refused by the cap trigger', db.query(
  `INSERT INTO lg_wishlist_items (wishlist_id, kind, location_id, gift_id) SELECT id, 'surprise', gen_random_uuid(), gen_random_uuid() FROM lg_wishlists WHERE customer_id = $1`, [me]), 'wishlist_full');
r = await put(me, 'choice', locA, giftA2);
ok('an existing wish still reads as exists on a full list (no replace prompt)', r.status === 'exists');

// Replace: atomic, old Like kept
const victim = ids[0];
const victimGift = (await one('SELECT gift_id FROM lg_wishlist_items WHERE id = $1', [victim])).gift_id;
await db.query(`INSERT INTO likes (customer_id, entity_type, entity_id) VALUES ($1, 'gift', $2) ON CONFLICT DO NOTHING`, [me, victimGift]);
r = await put(me, 'surprise', await uuid(), tenthGift, victim);
ok('replace adds the new wish', r.status === 'added' && r.replaced_item_id === victim);
ok('replace removes exactly the chosen wish, count stays nine', (await count('SELECT count(*) n FROM lg_wishlist_items WHERE id = $1', [victim])) === 0
  && (await count(`SELECT count(*) n FROM lg_wishlist_items i JOIN lg_wishlists w ON w.id = i.wishlist_id WHERE w.customer_id = $1`, [me])) === 9);
ok('the replaced wish keeps its Like', (await count(`SELECT count(*) n FROM likes WHERE entity_id = $1`, [victimGift])) === 1);
ok('the incoming source is liked on success', (await count(`SELECT count(*) n FROM likes WHERE entity_id = $1`, [tenthGift])) === 1);
const otherItem = (await put(other, 'surprise', await uuid(), await uuid())).item_id;
r = await put(me, 'surprise', await uuid(), await uuid(), otherItem);
ok('replacing another account\'s wish is refused (replace_not_found)', r.status === 'replace_not_found');
ok('... and their wish is untouched', (await count('SELECT count(*) n FROM lg_wishlist_items WHERE id = $1', [otherItem])) === 1);

// Replace is all-or-nothing: when the Like insert fails after the old wish was deleted, the whole call rolls back
const before = await count(`SELECT count(*) n FROM lg_wishlist_items i JOIN lg_wishlists w ON w.id = i.wishlist_id WHERE w.customer_id = $1`, [me]);
const sentinel = await uuid();
await db.exec(`CREATE FUNCTION fail_like() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_id = '${sentinel}' THEN RAISE EXCEPTION 'like insert failed'; END IF; RETURN NEW; END $$;
  CREATE TRIGGER fail_like BEFORE INSERT ON likes FOR EACH ROW EXECUTE FUNCTION fail_like();`);
await rejects('a failure late in the replace aborts the call', put(me, 'surprise', await uuid(), sentinel, ids[1]), 'like insert failed');
ok('nothing was removed or added by the aborted replace', (await count(`SELECT count(*) n FROM lg_wishlist_items i JOIN lg_wishlists w ON w.id = i.wishlist_id WHERE w.customer_id = $1`, [me])) === before
  && (await count('SELECT count(*) n FROM lg_wishlist_items WHERE id = $1', [ids[1]])) === 1
  && (await count('SELECT count(*) n FROM lg_wishlist_items WHERE gift_id = $1', [sentinel])) === 0);
await db.exec('DROP TRIGGER fail_like ON likes; DROP FUNCTION fail_like();');
await rejects('an invalid kind is refused', put(me, 'bogus', locA, await uuid()), 'invalid wish kind');

// Shares
const wl = (await one('SELECT id FROM lg_wishlists WHERE customer_id = $1', [me])).id;
const tok1 = 'a'.repeat(43);
await db.query('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2)', [wl, tok1]);
await rejects('a second active token for the same Wishlist is refused', db.query('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2)', [wl, 'b'.repeat(43)]), 'uq_lg_wishlist_shares_active');
await rejects('a short token is refused', db.query('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2)', [wl, 'short']), 'check');
await db.query('UPDATE lg_wishlist_shares SET revoked_at = now() WHERE token = $1', [tok1]);
ok('revoke works', (await count('SELECT count(*) n FROM lg_wishlist_shares WHERE revoked_at IS NULL AND wishlist_id = $1', [wl])) === 0);
await rejects('a revoked token cannot revive', db.query('UPDATE lg_wishlist_shares SET revoked_at = NULL WHERE token = $1', [tok1]), 'immutable');
await rejects('a token cannot change', db.query(`UPDATE lg_wishlist_shares SET token = $2 WHERE token = $1`, [tok1, 'c'.repeat(43)]), 'immutable');
await db.query('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2)', [wl, 'd'.repeat(43)]);
ok('re-sharing after revoke creates a new active token', (await count('SELECT count(*) n FROM lg_wishlist_shares WHERE revoked_at IS NULL AND wishlist_id = $1', [wl])) === 1);
await rejects('a revoked token value cannot be reused', db.query('INSERT INTO lg_wishlist_shares (wishlist_id, token) VALUES ($1, $2)', [wl, tok1]), 'unique');

// RLS, grants, cascade, CMS
for (const t of ['lg_wishlists', 'lg_wishlist_items', 'lg_wishlist_shares']) {
  ok(`${t} has RLS enabled`, (await one(`SELECT relrowsecurity r FROM pg_class WHERE relname = $1`, [t])).r === true);
  ok(`${t} is not readable by anon`, (await one(`SELECT has_table_privilege('anon', $1, 'SELECT') p`, [t])).p === false);
}
ok('anon cannot execute lg_wishlist_put', (await one(`SELECT has_function_privilege('anon', 'lg_wishlist_put(uuid, text, uuid, uuid, uuid)', 'EXECUTE') p`)).p === false);
ok('service_role can execute lg_wishlist_put', (await one(`SELECT has_function_privilege('service_role', 'lg_wishlist_put(uuid, text, uuid, uuid, uuid)', 'EXECUTE') p`)).p === true);
ok('nav.tab.gift NL reads Mijn Gifts', (await one(`SELECT value FROM lg_cms_content WHERE key = 'nav.tab.gift' AND locale = 'nl'`)).value === 'Mijn Gifts');
ok('nav.tab.gift EN unchanged', (await one(`SELECT value FROM lg_cms_content WHERE key = 'nav.tab.gift' AND locale = 'en'`)).value === 'My Gifts');
await db.query('DELETE FROM lg_wishlists WHERE id = $1', [wl]);
ok('deleting a Wishlist removes its items and shares', (await count('SELECT count(*) n FROM lg_wishlist_items WHERE wishlist_id = $1', [wl])) === 0
  && (await count('SELECT count(*) n FROM lg_wishlist_shares WHERE wishlist_id = $1', [wl])) === 0);
ok('... but keeps the Likes', (await count(`SELECT count(*) n FROM likes WHERE customer_id = $1 AND entity_id = $2`, [me, giftA1])) === 1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
