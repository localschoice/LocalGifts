/**
 * scripts/seed-wrapped-test-stories.js
 *
 * #52 Master V2, client answer 7: "You may create temporary stories in staging to test the complete functionality. Keep the 45 official
 * stories in Draft until I provide and approve the final texts. Test stories must never appear in production."
 *
 * Creates clearly marked TEST stories (is_test = true, story numbers from 900001, "[TEST]" in the admin title and in every text) that are
 * ACTIVE in both languages, so the whole flow can be exercised: several vibes for Birthday (two Funny variants, so "Another Story" can be
 * tested), I love you, Get well soon and Just because, plus stories with and without Together text.
 *
 * The backend only serves test stories where WRAPPED_ALLOW_TEST_STORIES=true (local / staging). That variable is never set on production.
 * Safe to re-run (existing test numbers are skipped). `--remove` deletes every test story again.
 *
 * Usage (from BACKEND/):  node scripts/seed-wrapped-test-stories.js [--remove]
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { TEST_STORY_NUMBER_START } from '../constants/wrapped.js';

const REMOVE = process.argv.includes('--remove');

// [wish system keys], vibe, together text?
const TEST_STORIES = [
  [['gw_birthday'], 'funny', true],
  [['gw_birthday'], 'funny', false],        // a second Funny variant for the same Wish: "Another Story"
  [['gw_birthday'], 'cheeky', true],
  [['gw_birthday'], 'dry', false],
  [['gw_birthday'], 'celebratory', true],
  [['gw_birthday', 'gw_anniversary'], 'mysterious', false],
  [['gw_i_love_you'], 'romantic', true],
  [['gw_i_love_you'], 'sweet', true],
  [['gw_get_well'], 'encouraging', false],
  [['gw_get_well'], 'sweet', false],
  [['gw_just_because'], 'funny', true],
  [['gw_just_because'], 'stylish', false],
];

const text = (n, vibe, locale, field) => {
  const nl = { hook: 'Hallo! Dit is een testverhaal.', story: 'Dit is een tijdelijk TESTVERHAAL om de hele Wrapped-flow te testen. Het is niet het echte verhaal.', twist: 'En dan: de testtwist. Er komt iets aan.', reveal_lead: 'Dit is wat er voor jou klaarstaat:', together_text: 'Je kunt het samen beleven. Dit is alleen testtekst.' };
  const en = { hook: 'Hello! This is a test story.', story: 'This is a temporary TEST STORY used to test the whole Wrapped flow. It is not the real story.', twist: 'And then: the test twist. Something is coming.', reveal_lead: 'This is what is waiting for you:', together_text: 'You can enjoy it together. This is test text only.' };
  return `[TEST #${n} · ${vibe}] ${(locale === 'nl' ? nl : en)[field]}`;
};

if (REMOVE) {
  const { data: tpl } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('is_test', true);
  const ids = (tpl ?? []).map((t) => t.id);
  // history rows are insert-only (no delete), so test stories that were ever saved keep their history rows: they are only removed when
  // they have none. Deleting the template cascades to contents and wish mappings.
  let removed = 0;
  for (const id of ids) {
    const { error } = await supabaseAdmin.from('wrapped_story_templates').delete().eq('id', id);
    if (!error) removed++;
    else console.log('  could not delete', id, error.message);
  }
  console.log(`removed ${removed} of ${ids.length} test stories`);
  process.exit(0);
}

const { data: vibes } = await supabaseAdmin.from('wrapped_vibes').select('key');
if (!vibes?.length) { console.error('wrapped_vibes is empty: apply migration 187 first.'); process.exit(1); }
const { data: wishes } = await supabaseAdmin.from('give_taxonomy_items').select('id, system_key').eq('group', 'goal_wish');
const wishId = new Map((wishes ?? []).map((w) => [w.system_key, w.id]));

let created = 0;
for (const [i, [wishKeys, vibe, withTogether]] of TEST_STORIES.entries()) {
  const number = TEST_STORY_NUMBER_START + i;
  const { data: exists } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('story_number', number).maybeSingle();
  if (exists) continue;
  const { data: tpl, error } = await supabaseAdmin.from('wrapped_story_templates')
    .insert({ story_number: number, internal_title: `[TEST] ${wishKeys.join(' + ')} – ${vibe} – #${number}`, vibe_key: vibe, is_test: true }).select('id').single();
  if (error) throw error;
  await supabaseAdmin.from('wrapped_story_wishes').insert(wishKeys.map((k) => ({ story_id: tpl.id, wish_id: wishId.get(k) })).filter((r) => r.wish_id));
  for (const locale of ['nl', 'en']) {
    const now = new Date().toISOString();
    const row = {
      story_id: tpl.id, locale, status: 'active', content_version: 1, approved_at: now, activated_at: now,
      hook: text(number, vibe, locale, 'hook'), story: text(number, vibe, locale, 'story'), twist: text(number, vibe, locale, 'twist'),
      reveal_lead: text(number, vibe, locale, 'reveal_lead'), together_text: withTogether ? text(number, vibe, locale, 'together_text') : null,
    };
    const { data: c, error: cErr } = await supabaseAdmin.from('wrapped_story_contents').insert(row).select('*').single();
    if (cErr) throw cErr;
    await supabaseAdmin.from('wrapped_story_content_versions').insert({ story_id: tpl.id, locale, content_version: 1, hook: c.hook, story: c.story, twist: c.twist, reveal_lead: c.reveal_lead, together_text: c.together_text, status: 'active', event: 'created', note: 'Staging test story' });
  }
  created++;
}
console.log(`test stories created: ${created} (total test stories: ${TEST_STORIES.length}). Served only where WRAPPED_ALLOW_TEST_STORIES=true.`);
process.exit(0);
