/**
 * scripts/verify-gift-card-a1-migrations.mjs
 *
 * Runs migrations 193 + 207 + 208 twice on a throwaway in-memory Postgres (PGlite), seeded to look like the live card tables (CARD10-13, CARD98
 * with five versions, sold Gifts on old versions), then checks that sold Gifts keep their card, RLS/grants and the freeze triggers.
 * Nothing here can reach a real database.
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-gift-card-a1-migrations.mjs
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
const migrations = new URL('../db/migrations/', import.meta.url);
const read = (name) => readFileSync(new URL(name, migrations), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

const db = new PGlite();
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE FUNCTION set_updated_at() RETURNS trigger AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$ LANGUAGE plpgsql;
  CREATE TABLE give3_moments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE, key text UNIQUE);
  INSERT INTO give3_moments (code, key) VALUES ('M01','birthday'),('M02','holidays'),('M03','celebrate'),('M04','love'),('M05','thank_you'),('M06','support'),('M07','new_beginning'),('M08','just_because'),('M09','for_myself');
  CREATE TABLE lg_checkout_intents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'open', personal_message text, sender_name text);
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'delivered', personal_message text, balance_cents int);
`);
await db.exec(read('193_gift_card_templates.sql'));
// the live extras
await db.exec(`
  INSERT INTO gift_card_templates (code, theme, label_nl, label_en, title_nl, title_en, message_nl, message_en, display_order) VALUES
    ('CARD10','graphite','Graphite','Graphite','Een cadeau voor jou','A gift for you','m','m',10),
    ('CARD11','ivory_gold','Ivoor & goud','Ivory Gold','Met veel waardering','With appreciation','m','m',11),
    ('CARD12','festive','Feestelijk','Festive','Feest!','Let''s party!','m','m',12),
    ('CARD13','playful','Speels','Playful','Zomaar voor jou','Just for fun','m','m',13);
  INSERT INTO gift_card_templates (code, theme, label_nl, label_en, title_nl, title_en, message_nl, message_en, display_order, active) VALUES ('CARD98','neutral','[SMOKE TEST] kaart','[SMOKE TEST] card','Testtitel','x','m','m',98,false);
  UPDATE gift_card_templates SET title_en = 'CHANGED TITLE' WHERE code = 'CARD98';
  UPDATE gift_card_template_occasions SET occasion_key = 'Get well soon' WHERE occasion_key = 'Get well';
  INSERT INTO gift_instances (card_template_id, card_title, card_subtitle, card_content_version, personal_message, sender_name)
    SELECT id, 'Gefeliciteerd!', 'Op een dag vol plezier', 1, 'old message', 'Old sender' FROM gift_card_templates WHERE code IN ('CARD01','CARD11');
  INSERT INTO lg_checkout_intents (status, card_template_id, card_title, card_content_version, personal_message) SELECT 'paid', id, 'Dankjewel', 1, 'x' FROM gift_card_templates WHERE code = 'CARD05';
  INSERT INTO lg_checkout_intents (status, card_template_id, card_title, card_content_version) SELECT 'open', id, 'Dankjewel', 1 FROM gift_card_templates WHERE code = 'CARD05';
`);
const rows = async (sql, p) => (await db.query(sql, p)).rows;
const before = await rows(`SELECT code, theme FROM gift_card_templates ORDER BY code`);
const beforeInstances = await rows(`SELECT * FROM gift_instances ORDER BY id`);

for (const f of ['207_gift_card_a1_schema.sql', '208_gift_card_a1_collection.sql']) await db.exec(read(f));
ok('207 + 208 apply on the live-shaped schema', true);
const once = await rows(`SELECT code, content_version FROM gift_card_templates ORDER BY code`);
const versionsOnce = (await rows(`SELECT count(*)::int n FROM gift_card_template_versions`))[0].n;

// an Admin edit after launch, then a re-run
await db.exec(`UPDATE gift_card_templates SET title_en = 'Admin edit' WHERE code = 'CARD03'; UPDATE gift_card_template_occasions SET template_id = (SELECT id FROM gift_card_templates WHERE code='CARD15') WHERE occasion_key = 'Birthday'`);
for (const f of ['207_gift_card_a1_schema.sql', '208_gift_card_a1_collection.sql']) await db.exec(read(f));
ok('207 + 208 rerun cleanly', true);
const t = async (code) => (await rows(`SELECT * FROM gift_card_templates WHERE code = $1`, [code]))[0];
ok('rerun keeps an Admin title edit', (await t('CARD03')).title_en === 'Admin edit');
ok('rerun keeps an Admin occasion link', (await rows(`SELECT t.code FROM gift_card_template_occasions o JOIN gift_card_templates t ON t.id=o.template_id WHERE occasion_key='Birthday'`))[0].code === 'CARD15');
ok('rerun adds no version rows beyond the Admin edit', (await rows(`SELECT count(*)::int n FROM gift_card_template_versions`))[0].n === versionsOnce + 1);

const cards = await rows(`SELECT code, label_en, art_version, active, content_version, subtitle_allowed FROM gift_card_templates ORDER BY code`);
const a1 = cards.filter((c) => c.art_version === 'a1-v1');
ok('15 cards on art a1-v1', a1.length === 15 && a1[0].code === 'CARD01' && a1[14].code === 'CARD15');
ok('all 15 active with subtitle allowed', a1.every((c) => c.active && c.subtitle_allowed));
ok('names', a1[0].label_en === 'Noir' && a1[14].label_en === 'Blue Spark');
ok('CARD01-13 moved to version 2 (CARD03 3 after the Admin edit), CARD14/15 are new at 1', a1.filter((c) => c.code <= 'CARD13' && c.code !== 'CARD03').every((c) => c.content_version === 2) && (await t('CARD03')).content_version === 3 && (await t('CARD14')).content_version === 1);
const c98 = await t('CARD98');
ok('CARD98 untouched: inactive, Testtitel, no art', c98.active === false && c98.title_nl === 'Testtitel' && c98.art_version === null && c98.content_version === 2);
ok('no sample names in stored copy', (await rows(`SELECT count(*)::int n FROM gift_card_templates WHERE message_nl ~ 'Sophie|Emma' OR message_en ~ 'Sophie|Emma'`))[0].n === 0);

// sold Gifts
const afterInstances = await rows(`SELECT * FROM gift_instances ORDER BY id`);
ok('sold Gift rows byte-identical', JSON.stringify(afterInstances) === JSON.stringify(beforeInstances));
const frozen = await rows(`
  SELECT t.code, v.snapshot FROM gift_instances g JOIN gift_card_templates t ON t.id = g.card_template_id
  JOIN gift_card_template_versions v ON v.template_id = g.card_template_id AND v.content_version = g.card_content_version ORDER BY t.code`);
ok('sold CARD01 resolves to its old theme, no art', frozen[0].code === 'CARD01' && frozen[0].snapshot.theme === 'birthday' && !frozen[0].snapshot.art_version);
ok('sold CARD11 resolves to ivory_gold, not Art Deco', frozen[1].code === 'CARD11' && frozen[1].snapshot.theme === 'ivory_gold' && !frozen[1].snapshot.art_version);
const now = await rows(`SELECT v.snapshot FROM gift_card_templates t JOIN gift_card_template_versions v ON v.template_id=t.id AND v.content_version=t.content_version WHERE t.code='CARD01'`);
ok('new CARD01 version snapshot holds the art version', now[0].snapshot.art_version === 'a1-v1' && now[0].snapshot.title_en === 'For you. With style.');
ok('theme change alone is versioned', before.find((b) => b.code === 'CARD01').theme === 'birthday' && (await t('CARD01')).theme === 'a1_noir');

// moments
const top = await rows(`SELECT m.key, m.label_nl, array_agg(t.code ORDER BY c.rank) cards FROM gift_card_moments m JOIN gift_card_moment_cards c ON c.moment_id=m.id JOIN gift_card_templates t ON t.id=c.template_id GROUP BY m.key,m.label_nl,m.display_order ORDER BY m.display_order`);
const expected = [['Iets te vieren','CARD03','CARD15','CARD11'],['Een succes belonen','CARD01','CARD13','CARD11'],['Liefde laten voelen','CARD05','CARD08','CARD02'],['Waardering laten zien','CARD02','CARD10','CARD01'],['Er voor iemand zijn','CARD06','CARD14','CARD02'],['Een boost geven','CARD12','CARD13','CARD01'],['Geluk meegeven','CARD07','CARD15','CARD03'],['Zomaar blij maken','CARD04','CARD09','CARD02'],['Samen genieten','CARD08','CARD11','CARD10']];
ok('nine moments keep the exact ordered top three', JSON.stringify(top.map((m) => [m.label_nl, ...m.cards])) === JSON.stringify(expected));
const links = await rows(`SELECT m.key, t.code FROM gift_card_template_moments l JOIN give3_moments m ON m.id=l.moment_id JOIN gift_card_templates t ON t.id=l.template_id`);
ok('Give Moments relinked, For Myself still has no card', links.length === 8 && links.find((l) => l.key === 'birthday').code === 'CARD03' && !links.some((l) => l.key === 'for_myself'));
ok('Get well keeps CARD06 and its own wording', (await rows(`SELECT o.title_nl, t.code FROM gift_card_template_occasions o JOIN gift_card_templates t ON t.id=o.template_id WHERE occasion_key='Get well soon'`))[0].title_nl === 'Beterschap');

// freezes
const g = afterInstances[0].id;
await rejects('issued Gift: card title cannot change', db.query(`UPDATE gift_instances SET card_title='x' WHERE id=$1`, [g]), 'cannot be changed');
await rejects('issued Gift: message cannot change', db.query(`UPDATE gift_instances SET personal_message='x' WHERE id=$1`, [g]), 'cannot be changed');
await db.query(`UPDATE gift_instances SET status='partially_redeemed', balance_cents=10 WHERE id=$1`, [g]);
ok('issued Gift: other columns still update', true);
await rejects('paid order: card cannot change', db.query(`UPDATE lg_checkout_intents SET card_title='x' WHERE status='paid'`), 'cannot be changed');
await db.query(`UPDATE lg_checkout_intents SET card_title='Nieuw' WHERE status='open'`);
ok('open order: card still editable', true);
await rejects('version rows cannot be rewritten', db.query(`UPDATE gift_card_template_versions SET snapshot='{}'`), 'immutable');
await rejects('moment rank limited to 1-3', db.query(`INSERT INTO gift_card_moment_cards SELECT moment_id, 4, template_id FROM gift_card_moment_cards LIMIT 1`));
await rejects('a card appears once per moment', db.query(`UPDATE gift_card_moment_cards SET template_id=(SELECT template_id FROM gift_card_moment_cards c2 WHERE c2.moment_id=gift_card_moment_cards.moment_id AND c2.rank=2) WHERE rank=1`));

// security
const sec = await rows(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('gift_card_moments','gift_card_moment_cards')`);
ok('RLS on for the new tables', sec.length === 2 && sec.every((r) => r.relrowsecurity));
const grants = await rows(`SELECT grantee FROM information_schema.role_table_grants WHERE table_name IN ('gift_card_moments','gift_card_moment_cards') AND grantee IN ('anon','authenticated','PUBLIC')`);
ok('no anon/authenticated grants', grants.length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
