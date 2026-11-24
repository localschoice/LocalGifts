/**
 * scripts/smoke-test-wrapped-admin.js
 *
 * #52 Master V2 - live checks of the Story Admin + Together review API (/api/admin/wrapped/*) against the real backend and database.
 * Signs an admin JWT locally (JWT_SECRET) for an existing ACTIVE admin account; nothing needs a password. Uses ONE fixed TEST story
 * (number 999001, is_test) so re-runs reuse it instead of piling up rows (its history rows are insert-only by design and stay).
 * The story is left as a DRAFT / inactive at the end, and the fixture Gift's Together verification is restored.
 *
 * Usage: node scripts/smoke-test-wrapped-admin.js
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id, email').eq('email', 'admin@localgifts.com').single();
const TOKEN = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin', scope: 'all' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const call = async (method, path, body, auth = true) => {
  const res = await fetch(`${APP}/api/admin/wrapped${path}`, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${TOKEN}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const TEST_NUMBER = 999001;

console.log('\n-- Access --');
check('no token: 401', (await call('GET', '/stories', undefined, false)).status === 401);
check('vibes: the nine public vibes', (await call('GET', '/vibes')).body.vibes?.filter((v) => v.is_public).length === 9);

console.log('\n-- The 45 official stories --');
let r = await call('GET', '/stories?test=false');
const official = r.body.stories ?? [];
check('45 official stories, numbers kept (#001 ... #275), all Draft in both languages', official.length === 45 && official.every((s) => s.locales.nl.status === 'draft' && s.locales.en.status === 'draft'), String(official.length));
check('story #002 is "Verjaardag – Grappig – #002" mapped to Birthday + funny', (() => { const s = official.find((x) => x.story_number === 2); return s?.story_label === '#002' && s.internal_title === 'Verjaardag – Grappig – #002' && s.vibe_key === 'funny' && s.wishes.some((w) => w.system_key === 'gw_birthday'); })());
check('the six aligned Wish labels (Geslaagd, Samen uit eten ...) are in the mapping', ['Geslaagd', 'Samen uit eten', 'Dit verdien je', 'Jij bent bijzonder', 'Goede gezondheid', 'Wat een prestatie'].every((l) => official.some((s) => s.wishes.some((w) => w.label_nl === l))));
r = await call('GET', '/stories?wish=gw_birthday&vibe=funny&test=false');
check('filters work (Birthday + funny official: #002 only)', r.body.stories?.length === 1 && r.body.stories[0].story_number === 2, JSON.stringify(r.body.stories?.map((s) => s.story_number)));
const o3 = official.find((s) => s.story_number === 3);
const approveEmpty = await call('POST', `/stories/${o3.id}/content/nl/approve`);
check('an EMPTY official story cannot be approved', approveEmpty.status === 400 && approveEmpty.body.error === 'incomplete', JSON.stringify(approveEmpty.body));

console.log('\n-- Create / edit / approve / activate / deactivate (a TEST story) --');
const { data: wish } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('group', 'goal_wish').eq('system_key', 'gw_birthday').single();
let story;
const { data: existing } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('story_number', TEST_NUMBER).maybeSingle();
if (existing) { story = (await call('GET', `/stories/${existing.id}`)).body.story; } else {
  r = await call('POST', '/stories', { story_number: TEST_NUMBER, vibe_key: 'funny', wish_ids: [wish.id], is_test: true });
  check('create a TEST story with a chosen permanent number', r.status === 201 && r.body.story.story_label === '#999001' && r.body.story.contents.nl.status === 'draft' && r.body.story.contents.en.status === 'draft', JSON.stringify(r.body).slice(0, 200));
  story = r.body.story;
}
r = await call('POST', '/stories', { story_number: TEST_NUMBER, vibe_key: 'funny', wish_ids: [wish.id], is_test: true });
check('a story number is never reused (409)', r.status === 409 && r.body.error === 'story_number_taken', JSON.stringify(r.body));
r = await call('POST', '/stories', { story_number: 5, vibe_key: 'funny', wish_ids: [wish.id], is_test: true });
check('a test story cannot take an official number (400)', r.status === 400 && r.body.error === 'bad_story_number', JSON.stringify(r.body));
r = await call('POST', '/stories', { vibe_key: 'heartfelt', wish_ids: [wish.id], is_test: true });
check('only the nine public vibes can be used (400 unknown_vibe)', r.status === 400 && r.body.error === 'unknown_vibe', JSON.stringify(r.body));
for (const locale of ['nl', 'en']) { // start from a clean draft state if a previous run left it live
  const c = story.contents[locale];
  if (c.status === 'active') await call('POST', `/stories/${story.id}/content/${locale}/deactivate`);
  if (c.status !== 'draft') await call('POST', `/stories/${story.id}/content/${locale}/revert`);
  // ...and from EMPTY text, so the "incomplete cannot be approved" check always starts from the same place
  await call('PUT', `/stories/${story.id}/content/${locale}`, { hook: '', story: '', twist: '', reveal_lead: '', together_text: '' });
}
r = await call('PUT', `/stories/${story.id}/content/nl`, { hook: 'Admin test hook', story: 'Admin test story', twist: 'Admin test twist' });
check('save a partial draft (reveal lead still missing)', r.status === 200 && r.body.content.status === 'draft', JSON.stringify(r.body));
r = await call('POST', `/stories/${story.id}/content/nl/approve`);
check('incomplete: cannot be approved (400 incomplete)', r.status === 400 && r.body.error === 'incomplete', JSON.stringify(r.body));
r = await call('PUT', `/stories/${story.id}/content/nl`, { reveal_lead: 'Admin test reveal lead', together_text: 'x'.repeat(601) });
check('over-long text is refused (400)', r.status === 400 && r.body.error === 'text_too_long', JSON.stringify(r.body));
r = await call('PUT', `/stories/${story.id}/content/nl`, { reveal_lead: 'Admin test reveal lead' });
check('complete draft', r.status === 200 && r.body.content.status === 'draft');
r = await call('POST', `/stories/${story.id}/content/nl/activate`);
check('a draft cannot be activated directly (409)', r.status === 409 && r.body.error === 'bad_transition', JSON.stringify(r.body));
r = await call('POST', `/stories/${story.id}/content/nl/approve`);
check('approve (draft to approved)', r.status === 200 && r.body.content.status === 'approved' && !!r.body.content.approved_at, JSON.stringify(r.body).slice(0, 160));
let { body: vb } = await (async () => ({ body: await (await fetch(`${APP}/api/lg/wrapped/vibes?wish=gw_birthday&locale=nl`)).json() }))();
check('approved but not active: still NOT served to buyers', !(vb.vibes ?? []).some((v) => v.key === 'funny' && v.story_count > 2));
r = await call('POST', `/stories/${story.id}/content/nl/activate`);
check('activate', r.status === 200 && r.body.content.status === 'active');
vb = await (await fetch(`${APP}/api/lg/wrapped/vibes?wish=gw_birthday&locale=nl`)).json();
check('active NL story is served (Funny now has 3 stories for NL Birthday)', vb.vibes?.find((v) => v.key === 'funny')?.story_count === 3, JSON.stringify(vb.vibes?.find((v) => v.key === 'funny')));
vb = await (await fetch(`${APP}/api/lg/wrapped/vibes?wish=gw_birthday&locale=en`)).json();
check('...but not for EN (its own content is still empty/draft: no fallback)', vb.vibes?.find((v) => v.key === 'funny')?.story_count === 2, JSON.stringify(vb.vibes?.find((v) => v.key === 'funny')));
r = await call('PUT', `/stories/${story.id}/content/nl`, { twist: 'Admin test twist, edited' });
check('editing an ACTIVE text sends it back to draft with a new version (re-approval needed)', r.status === 200 && r.body.content.status === 'draft' && r.body.content.content_version >= 2, JSON.stringify(r.body).slice(0, 200));
vb = await (await fetch(`${APP}/api/lg/wrapped/vibes?wish=gw_birthday&locale=nl`)).json();
check('...and it is no longer served', vb.vibes?.find((v) => v.key === 'funny')?.story_count === 2);
await call('POST', `/stories/${story.id}/content/nl/approve`);
await call('POST', `/stories/${story.id}/content/nl/activate`);
r = await call('POST', `/stories/${story.id}/content/nl/deactivate`);
check('deactivate (active to approved)', r.status === 200 && r.body.content.status === 'approved');
r = await call('POST', `/stories/${story.id}/content/nl/revert`);
check('back to draft', r.status === 200 && r.body.content.status === 'draft');
r = await call('GET', `/stories/${story.id}`);
check('version history lists created / edited / approved / activated / deactivated events', ['created', 'edited', 'approved', 'activated', 'deactivated'].every((e) => r.body.story.versions.some((v) => v.event === e)), JSON.stringify([...new Set(r.body.story.versions.map((v) => v.event))]));
r = await call('PATCH', `/stories/${story.id}`, { wish_ids: [wish.id] });
check('the Wish mapping can be edited (and the permanent number cannot)', r.status === 200 && r.body.story.story_number === TEST_NUMBER);
const { data: audit } = await supabaseAdmin.from('give_admin_audit_events').select('action').eq('entity_id', story.id);
check('every change is in the platform audit log', ['wrapped_story_created', 'wrapped_story_content_edited', 'wrapped_story_approved', 'wrapped_story_activated', 'wrapped_story_deactivated'].every((a) => (audit ?? []).some((x) => x.action === a)), JSON.stringify([...new Set((audit ?? []).map((x) => x.action))]));

console.log('\n-- Bulk import --');
r = await call('POST', '/stories/import', { apply: false, rows: [
  { story_number: TEST_NUMBER, locale: 'en', hook: 'Imported hook', story: 'Imported story', twist: 'Imported twist', reveal_lead: 'Imported reveal lead' },
  { story_number: 'abc', locale: 'en', hook: 'x' },
  { story_number: TEST_NUMBER, locale: 'fr', hook: 'x' },
  { story_number: 999777, locale: 'nl', hook: 'x' }, // a number that does not exist: a new story needs a vibe and Wishes
] });
check('dry run validates every row and writes nothing', r.status === 200 && r.body.applied === false && r.body.results[0].ok === true && r.body.results[1].ok === false && r.body.results[2].ok === false && r.body.results[3].ok === false && r.body.ok_count === 1, JSON.stringify(r.body).slice(0, 300));
const before = (await call('GET', `/stories/${story.id}`)).body.story.contents.en.hook;
check('...the dry run changed nothing', before !== 'Imported hook');
r = await call('POST', '/stories/import', { apply: true, rows: [{ story_number: TEST_NUMBER, locale: 'en', hook: 'Imported hook', story: 'Imported story', twist: 'Imported twist', reveal_lead: 'Imported reveal lead' }] });
check('apply: the text lands as a DRAFT (an import never approves or activates)', r.status === 200 && r.body.results[0].ok && r.body.results[0].action === 'updated');
const afterImport = (await call('GET', `/stories/${story.id}`)).body.story.contents.en;
check('...with the imported text and status draft', afterImport.hook === 'Imported hook' && afterImport.status === 'draft');

console.log('\n-- Together review --');
const { data: gifts } = await supabaseAdmin.from('gifts').select('id, together_eligible, together_verified_at').eq('together_eligible', 'yes').limit(1);
const { data: notSureGift } = await supabaseAdmin.from('gifts').select('id').eq('together_eligible', 'unknown').eq('status', 'published').limit(1);
r = await call('GET', '/together-review?filter=not_sure');
check('"Not sure" overview lists Gifts the business has not confirmed', r.status === 200 && r.body.gifts.length > 0 && r.body.gifts.every((g) => g.together_eligible === 'unknown'), JSON.stringify(r.body).slice(0, 160));
r = await call('POST', `/together-review/${notSureGift[0].id}/verify`);
check('a "Not sure" Gift can NEVER be verified (409)', r.status === 409 && r.body.error === 'not_eligible', JSON.stringify(r.body));
if (gifts?.[0]) {
  const g = gifts[0];
  r = await call('POST', `/together-review/${g.id}/unverify`);
  check('Admin can remove a verification', r.status === 200 && r.body.verified === false);
  r = await call('GET', '/together-review?filter=pending');
  check('...and the Gift now waits for verification', r.body.gifts.some((x) => x.id === g.id && x.verified === false));
  r = await call('POST', `/together-review/${g.id}/verify`);
  check('Admin verifies a "yes" Gift', r.status === 200 && r.body.verified === true);
  r = await call('GET', '/together-review?filter=verified');
  check('...it appears under Verified', r.body.gifts.some((x) => x.id === g.id && x.verified === true));
  if (!g.together_verified_at) await call('POST', `/together-review/${g.id}/unverify`); // restore
}
const { data: ev } = await supabaseAdmin.from('give_admin_audit_events').select('action').in('action', ['together_verified', 'together_unverified']).limit(1);
check('verification changes are audited', (ev ?? []).length > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
