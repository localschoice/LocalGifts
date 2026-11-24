// Migration 236 (Universal Purchase Flow, 23 Nov 2026) on a real Postgres (PGlite): personalisation_mode on intents + Gifts (guided | editor |
// none | NULL only), reveal_share_token unique when set, and the migration is safe to run twice.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-purchase-flow-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE lg_checkout_intents (id text PRIMARY KEY, status text);
CREATE TABLE gift_instances (id text PRIMARY KEY, is_gift boolean);
INSERT INTO lg_checkout_intents VALUES ('i1','open'); INSERT INTO gift_instances VALUES ('g1', false), ('g2', false), ('g3', true);`);
const sql = readFileSync(new URL('../db/migrations/236_purchase_flow_gift_service.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // re-run
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
for (const m of ['guided', 'editor', 'none']) ok(await tryExec(`UPDATE lg_checkout_intents SET personalisation_mode='${m}' WHERE id='i1'`), `intent accepts ${m}`);
ok(await tryExec(`UPDATE lg_checkout_intents SET personalisation_mode=NULL WHERE id='i1'`), 'intent accepts NULL (older checkouts)');
ok(!(await tryExec(`UPDATE lg_checkout_intents SET personalisation_mode='package' WHERE id='i1'`)), 'intent refuses an unknown mode');
ok(await tryExec(`UPDATE gift_instances SET personalisation_mode='guided', reveal_share_token='tok-1' WHERE id='g1'`), 'gift stores mode + token');
ok(!(await tryExec(`UPDATE gift_instances SET personalisation_mode='x' WHERE id='g2'`)), 'gift refuses an unknown mode');
ok(!(await tryExec(`UPDATE gift_instances SET reveal_share_token='tok-1' WHERE id='g2'`)), 'share token is unique');
ok(await tryExec(`UPDATE gift_instances SET reveal_share_token=NULL WHERE id='g2'`) && await tryExec(`UPDATE gift_instances SET reveal_share_token=NULL WHERE id='g3'`), 'many Gifts without a token');
const rows = (await db.query(`SELECT id, personalisation_mode, reveal_share_token FROM gift_instances ORDER BY id`)).rows;
ok(rows[0].reveal_share_token === 'tok-1' && rows[1].personalisation_mode === null, 'existing rows untouched apart from the update');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
