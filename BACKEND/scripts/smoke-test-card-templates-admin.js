/**
 * scripts/smoke-test-card-templates-admin.js
 *
 * LocalGifts 1.0 sections 6 + 14 (Gift Card content management) - live checks of /api/admin/card-templates against the real backend and
 * database (migration 193 applied): admin-only access, the full list with version history, validated edits that are versioned, the
 * default card cannot be deactivated, Moment and occasion links, audit rows, and that customers only ever see the active templates.
 * Edits are made on the throwaway test template CARD98 (created by smoke-test-gift-card.js, kept inactive); anything shared is restored.
 *
 * Usage (from BACKEND/): node scripts/smoke-test-card-templates-admin.js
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
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${TOKEN}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const A = '/api/admin/card-templates';

let { data: test } = await supabaseAdmin.from('gift_card_templates').select('*').eq('code', 'CARD98').maybeSingle();
if (!test) {
  ({ data: test } = await supabaseAdmin.from('gift_card_templates').insert({ code: 'CARD98', theme: 'neutral', label_nl: '[SMOKE TEST] kaart', label_en: '[SMOKE TEST] card', title_nl: 'Testtitel', title_en: 'Test title', message_nl: 'Testbericht', message_en: 'Test message', active: false, display_order: 98 }).select().single());
}
const ID = test.id;
let r;

console.log('\n-- Access and read --');
check('no token: 401', (await call('GET', A, undefined, false)).status === 401);
r = await call('GET', A);
const nine = (r.body.templates ?? []).filter((t) => /^CARD0[1-9]$/.test(t.code));
check('admin sees the nine templates (and any inactive ones) with their content version', r.status === 200 && nine.length === 9 && nine.every((t) => t.content_version >= 1), JSON.stringify(r.body).slice(0, 200));
check('each template lists its Moments, occasions and a version history', nine.every((t) => Array.isArray(t.moment_keys) && Array.isArray(t.occasions) && t.versions.length >= 1));
check('the screen gets its pickers: 9 Moments, the occasion keys, the 9 themes', r.body.moments?.length === 9 && r.body.occasion_keys?.length > 0 && r.body.themes?.length === 9);
check('the inactive test template is visible to admin, with active = false', r.body.templates.find((t) => t.code === 'CARD98')?.active === false);

console.log('\n-- Edits are validated and versioned --');
const v0 = (await call('GET', A)).body.templates.find((t) => t.id === ID).content_version;
r = await call('PUT', `${A}/${ID}`, { title_en: 'Edited title', subtitle_en: 'Edited subtitle', message_en: 'Edited message' });
check('a content edit succeeds and bumps the content version', r.status === 200 && r.body.content_version === v0 + 1, JSON.stringify(r.body).slice(0, 200));
let listed = (await call('GET', A)).body.templates.find((t) => t.id === ID);
check('the new text is stored and the old version is kept in the history', listed.title_en === 'Edited title' && listed.versions.length >= 2 && listed.versions[0].content_version === v0 + 1 && listed.versions[1].snapshot.title_en !== 'Edited title');
r = await call('PUT', `${A}/${ID}`, { display_order: 98 });
check('a non-content edit (order) does not bump the version', r.status === 200 && (await call('GET', A)).body.templates.find((t) => t.id === ID).content_version === v0 + 1);
check('a title over 60 characters is refused (400)', (await call('PUT', `${A}/${ID}`, { title_en: 'x'.repeat(61) })).status === 400);
check('a message over 500 characters is refused (400)', (await call('PUT', `${A}/${ID}`, { message_en: 'x'.repeat(501) })).status === 400);
check('an empty required title is refused (400)', (await call('PUT', `${A}/${ID}`, { title_nl: '  ' })).status === 400);
check('an unknown theme is refused (400)', (await call('PUT', `${A}/${ID}`, { theme: 'glitter' })).status === 400);
check('the default card CARD09 cannot be deactivated (400)', (await call('PUT', `${A}/${nine.find((t) => t.code === 'CARD09').id}`, { active: false })).status === 400);
check('an unknown template is 404', (await call('PUT', `${A}/00000000-0000-0000-0000-000000000000`, { title_en: 'x' })).status === 404);

console.log('\n-- Active flag: customers only see active templates --');
let pub = (await (await fetch(`${APP}/api/lg/card-templates`)).json()).templates;
check('inactive: not offered to customers', !pub.some((t) => t.id === ID));
r = await call('PUT', `${A}/${ID}`, { active: true });
pub = (await (await fetch(`${APP}/api/lg/card-templates`)).json()).templates;
check('activated: offered with the edited copy', r.status === 200 && pub.find((t) => t.id === ID)?.title_en === 'Edited title');
await call('PUT', `${A}/${ID}`, { active: false });
pub = (await (await fetch(`${APP}/api/lg/card-templates`)).json()).templates;
check('deactivated again: gone from the customer list', !pub.some((t) => t.id === ID));

console.log('\n-- Moment and occasion links --');
const card01 = nine.find((t) => t.code === 'CARD01');
const originalCard01Moments = card01.moment_keys;
r = await call('PUT', `${A}/${ID}/moments`, { moment_keys: ['birthday'] });
check('a Moment can be moved onto another template', r.status === 200 && r.body.template.moment_keys.includes('birthday'), JSON.stringify(r.body).slice(0, 200));
listed = (await call('GET', A)).body.templates;
check('... and leaves the template it came from (a Moment suggests ONE template)', !listed.find((t) => t.code === 'CARD01').moment_keys.includes('birthday'));
check('an unknown Moment is refused (400)', (await call('PUT', `${A}/${ID}/moments`, { moment_keys: ['nope'] })).status === 400);
r = await call('PUT', `${A}/${card01.id}/moments`, { moment_keys: originalCard01Moments });
check('the original Moment mapping is restored', r.status === 200 && (await call('GET', A)).body.templates.find((t) => t.code === 'CARD01').moment_keys.includes('birthday') && !(await call('GET', A)).body.templates.find((t) => t.id === ID).moment_keys.includes('birthday'));

r = await call('POST', `${A}/${ID}/occasions`, { occasion_key: 'Smoke occasion', title_en: 'Smoke title', message_en: 'Smoke message' });
check('an occasion can be linked with its own title + message', r.status === 200 && r.body.template.occasions.some((o) => o.occasion_key === 'Smoke occasion' && o.title_en === 'Smoke title' && o.message_nl === null));
r = await call('POST', `${A}/${ID}/occasions`, { occasion_key: 'Smoke occasion', title_en: 'Smoke title 2' });
check('linking the same occasion again updates it (one row per occasion)', r.status === 200 && r.body.template.occasions.filter((o) => o.occasion_key === 'Smoke occasion').length === 1 && r.body.template.occasions.find((o) => o.occasion_key === 'Smoke occasion').title_en === 'Smoke title 2');
check('an empty occasion key is refused (400)', (await call('POST', `${A}/${ID}/occasions`, { occasion_key: '  ' })).status === 400);
r = await call('DELETE', `${A}/${ID}/occasions?occasion_key=${encodeURIComponent('Smoke occasion')}`);
check('the occasion link can be removed', r.status === 200 && !r.body.template.occasions.some((o) => o.occasion_key === 'Smoke occasion'));

console.log('\n-- Audit --');
const { data: audit } = await supabaseAdmin.from('give_admin_audit_events').select('action, actor_id, metadata').eq('entity_type', 'card_template').eq('entity_id', ID).order('created_at', { ascending: false }).limit(20);
const actions = new Set((audit ?? []).map((a) => a.action));
check('every change is audited with the admin as actor', ['card_template_updated', 'card_template_moments_updated', 'card_template_occasion_updated', 'card_template_occasion_removed'].every((a) => actions.has(a)) && audit.every((a) => a.actor_id === admin.id), [...actions].join(','));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
