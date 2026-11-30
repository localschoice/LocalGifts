// Migration 254 (Receive Yourself + optional Gift Reveal, 30 Nov 2026) on a real Postgres (PGlite): Reveal recipient name/email on intents
// and Gifts, send/open moments, a gift to someone else never holds a separate Reveal recipient, and the migration is safe to run twice.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-self-reveal-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE lg_checkout_intents (id text PRIMARY KEY, status text);
CREATE TABLE gift_instances (id text PRIMARY KEY, is_gift boolean NOT NULL DEFAULT false, revealed_at timestamptz);
INSERT INTO lg_checkout_intents VALUES ('i1','open'); INSERT INTO gift_instances (id, is_gift) VALUES ('self', false), ('sent', true);`);
const sql = readFileSync(new URL('../db/migrations/254_self_reveal_recipient.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // re-run
ok(true, 'runs twice');
const tryExec = async (q) => { try { await db.exec(q); return true; } catch { return false; } };
ok(await tryExec(`UPDATE lg_checkout_intents SET reveal_recipient_name='Mam', reveal_recipient_email='mam@example.invalid' WHERE id='i1'`), 'intent stores name + email');
ok(await tryExec(`UPDATE lg_checkout_intents SET reveal_recipient_name=NULL, reveal_recipient_email=NULL WHERE id='i1'`), 'intent accepts NULL (no Reveal recipient)');
ok(!(await tryExec(`UPDATE lg_checkout_intents SET reveal_recipient_email='no-at-sign' WHERE id='i1'`)), 'intent refuses a value that is no email');
ok(!(await tryExec(`UPDATE lg_checkout_intents SET reveal_recipient_name='${'x'.repeat(81)}' WHERE id='i1'`)), 'intent refuses a name over 80 characters');
ok(await tryExec(`UPDATE gift_instances SET reveal_recipient_name='Mam', reveal_recipient_email='mam@example.invalid', reveal_share_sent_at=now() WHERE id='self'`), 'Self Receive Gift stores the Reveal recipient + send moment');
ok(await tryExec(`UPDATE gift_instances SET reveal_share_opened_at=now() WHERE id='self'`), 'opened moment stored');
ok(!(await tryExec(`UPDATE gift_instances SET reveal_recipient_email='mam@example.invalid' WHERE id='sent'`)), 'a gift to someone else refuses a separate Reveal recipient');
const r = (await db.query(`SELECT revealed_at, reveal_share_opened_at FROM gift_instances WHERE id='self'`)).rows[0];
ok(r.revealed_at === null && r.reveal_share_opened_at !== null, 'Reveal opened does not touch the Gift\'s own revealed_at');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
