// Targeted CMS sync: copies the CURRENT dictionary text (local-gifts/src/lib/i18n/{en,nl}.js) for just the given keys
// into lg_cms_content - but only for rows nobody has edited in the admin (updated_by IS NULL), so real CMS edits are never overwritten.
//   node scripts/sync-cms-keys.mjs cs.hero.check1 cs.biz.title ...      (add --dry to only show what would change)
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import en from '../../local-gifts/src/lib/i18n/en.js';
import nl from '../../local-gifts/src/lib/i18n/nl.js';

const dry = process.argv.includes('--dry');
const keys = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!keys.length) { console.error('Give at least one key.'); process.exit(1); }

for (const [locale, dict] of [['en', en], ['nl', nl]]) {
  for (const key of keys) {
    const value = dict[key];
    if (value === undefined) { console.log(`skip   ${locale} ${key} (not in dictionary)`); continue; }
    const { data: row, error } = await supabaseAdmin.from('lg_cms_content').select('value, updated_by').eq('key', key).eq('locale', locale).maybeSingle();
    if (error) throw error;
    if (!row) { console.log(`absent ${locale} ${key} (no CMS row, dictionary is used as is)`); continue; }
    if (row.updated_by) { console.log(`kept   ${locale} ${key} (edited in the admin by someone - not touched)`); continue; }
    if (row.value === value) { console.log(`same   ${locale} ${key}`); continue; }
    if (dry) { console.log(`would  ${locale} ${key}: "${row.value}" -> "${value}"`); continue; }
    const { error: upErr } = await supabaseAdmin.from('lg_cms_content').update({ value }).eq('key', key).eq('locale', locale).is('updated_by', null);
    if (upErr) throw upErr;
    console.log(`synced ${locale} ${key}`);
  }
}
process.exit(0);
