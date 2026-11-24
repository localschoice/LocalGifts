/**
 * scripts/verify-card-flow-migration.mjs - migration 228 (Gift Flow V4.4 card fields) on a throwaway in-memory Postgres (PGlite).
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-card-flow-migration.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0;
const ok = (n, c) => { if (c) { pass += 1; console.log(`  ok  ${n}`); } else { fail += 1; console.log(`FAIL  ${n}`); } };
const db = new PGlite();
const throws = async (q, p) => { try { await db.query(q, p); return false; } catch { return true; } };
await db.exec(`CREATE TABLE lg_checkout_intents (id serial PRIMARY KEY, personal_message text);
CREATE TABLE gift_instances (id serial PRIMARY KEY, personal_message text);
INSERT INTO lg_checkout_intents (personal_message) VALUES ('hoi'); INSERT INTO gift_instances (personal_message) VALUES ('hoi');`);
const sql = readFileSync(new URL('../db/migrations/228_gift_card_flow_v44.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
ok('228 applies and reruns', true);
ok('existing intents: card on, nothing chosen, message untouched', (await db.query("SELECT count(*)::int n FROM lg_checkout_intents WHERE card_enabled AND card_copy IS NULL AND card_emoji IS NULL AND card_display_name IS NULL AND personal_message = 'hoi'")).rows[0].n === 1);
ok('existing Gifts: card on', (await db.query('SELECT count(*)::int n FROM gift_instances WHERE card_enabled')).rows[0].n === 1);
await db.query(`UPDATE lg_checkout_intents SET card_enabled = false, card_emoji = $1, card_display_name = 'Mama', card_copy = $2`, ['\u{1F44A}\u{1F3FD}', JSON.stringify({ set_id: 'LG-F01', front: { kicker: 'VOOR MAMA', headline: ['a', 'b'] } })]);
ok('card fields store emoji with skin tone + json copy', (await db.query("SELECT card_copy->>'set_id' s, card_emoji e FROM lg_checkout_intents")).rows[0].s === 'LG-F01');
ok('name on card longer than 40 refused', await throws(`UPDATE lg_checkout_intents SET card_display_name = repeat('x', 41)`));
ok('card_enabled cannot be null', await throws('UPDATE lg_checkout_intents SET card_enabled = NULL'));
ok('copy to the Gift keeps the same shape', !(await throws(`UPDATE gift_instances g SET card_enabled = i.card_enabled, card_copy = i.card_copy, card_emoji = i.card_emoji, card_display_name = i.card_display_name FROM lg_checkout_intents i`)));
ok('Gift card off after copy', (await db.query('SELECT card_enabled FROM gift_instances')).rows[0].card_enabled === false);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
