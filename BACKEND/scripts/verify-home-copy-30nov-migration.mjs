// Migration 248 (Home "Help me choose" banner copy, 30 Nov 2026) on a real Postgres (PGlite): the four seeded rows change, an Admin
// edit and other keys are untouched, a second run changes nothing.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-home-copy-30nov-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const db = new PGlite();
await db.exec(`CREATE TABLE lg_cms_content (key text, locale text, value text, updated_at timestamptz, PRIMARY KEY (key, locale));
INSERT INTO lg_cms_content VALUES
 ('home.assistant_title','nl','Vind het perfecte cadeau',NULL),
 ('home.assistant_title','en','Find the perfect gift',NULL),
 ('home.assistant_body','nl','Beantwoord een paar korte vragen en wij stellen cadeaus voor die passen.',NULL),
 ('home.assistant_body','en','Answer a few simple questions and we’ll suggest gifts that fit.',NULL),
 ('home.assistant_label','nl','HULP NODIG BIJ KIEZEN?',NULL),
 ('home.help_me_choose','nl','Help mij kiezen',NULL);`);
const sql = readFileSync(new URL('../db/migrations/248_home_brand_copy_30nov.sql', import.meta.url), 'utf8');
await db.exec(sql);
const val = async (k, l) => (await db.query('SELECT value, updated_at FROM lg_cms_content WHERE key=$1 AND locale=$2', [k, l])).rows[0];
ok((await val('home.assistant_title', 'nl')).value === 'Hulp nodig bij het kiezen?', 'NL title');
ok((await val('home.assistant_title', 'en')).value === 'Need help choosing a gift?', 'EN title');
ok((await val('home.assistant_body', 'nl')).value === 'Kies een gelegenheid en vertel waar de ander van houdt. Wij zoeken er lokale cadeaus bij.', 'NL body');
ok((await val('home.assistant_body', 'en')).value === 'Pick an occasion and tell us what they like. We’ll suggest local gifts that fit.', 'EN body');
ok((await val('home.assistant_label', 'nl')).updated_at === null && (await val('home.help_me_choose', 'nl')).updated_at === null, 'other keys untouched');
await db.exec(`UPDATE lg_cms_content SET value='Admin tekst', updated_at=NULL WHERE key='home.assistant_title' AND locale='nl'`);
await db.exec(sql);
const t = await val('home.assistant_title', 'nl');
ok(t.value === 'Admin tekst' && t.updated_at === null, 'second run keeps Admin edits');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
