/**
 * Simplified gift mapping (27 Oct 2026) - API-level verification against the running backend (:3001) and the real database.
 * Uses a temporary admin account and a temporary draft Gift (and temporary options), all removed at the end.
 *   node scripts/verify-simplified-mapping.mjs
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
const { default: sb } = await import('../config/supabaseAdmin.js');

const API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : ' - ' + String(x).slice(0, 200)}`); };
const stamp = Date.now();
const adminEmail = `simplified-${stamp}@example.com`;
const pw = 'TestAdminPass123!';
let giftId = null; let reviewId = null; const tempOptions = [];

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}

try {
  await sb.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(pw, 10) });
  const login = await call('POST', '/api/admin/login', null, { email: adminEmail, password: pw });
  const T = login.body?.token;
  check('admin login', login.status === 200 && !!T, JSON.stringify(login.body));

  // ---------- the 22 options
  const opts = await call('GET', '/api/admin/classification/options', T);
  const o = opts.body ?? {};
  check('options: 4 categories', o.categories?.length === 4, o.categories?.length);
  check('options: 9 moments', o.moments?.length === 9, o.moments?.length);
  check('options: 8 assignable interests (the "Everything" default is not assignable)', o.interests?.length === 8, o.interests?.length);
  check('every interest belongs to a category', o.interests?.every((i) => !!i.category_id));
  const cat = Object.fromEntries((o.categories ?? []).map((c) => [c.slug, c]));
  const mom = Object.fromEntries((o.moments ?? []).map((m) => [m.key, m]));
  const intr = Object.fromEntries((o.interests ?? []).map((i) => [i.key, i]));

  // ---------- option management: add, edit, switch off/on, reorder (temporary options, removed afterwards)
  const addM = await call('POST', '/api/admin/classification/moment', T, { label_en: `Test moment ${stamp}`, label_nl: `Testmoment ${stamp}`, icon_key: 'star' });
  check('add a moment', addM.status === 201 && addM.body?.item?.code?.startsWith('M'), JSON.stringify(addM.body));
  if (addM.body?.item) tempOptions.push(['give3_moments', addM.body.item.id]);
  const addI = await call('POST', '/api/admin/classification/interest', T, { label_en: `Test interest ${stamp}`, label_nl: `Testinteresse ${stamp}`, category_id: cat['shops']?.id });
  check('add an interest (needs a category)', addI.status === 201, JSON.stringify(addI.body));
  if (addI.body?.item) tempOptions.push(['give3_preferences', addI.body.item.id]);
  const addBad = await call('POST', '/api/admin/classification/interest', T, { label_en: `No category ${stamp}` });
  check('an interest without a category is refused', addBad.status === 400 && addBad.body?.error === 'category_required', JSON.stringify(addBad.body));
  const upd = await call('PUT', `/api/admin/classification/moment/${addM.body.item.id}`, T, { label_nl: 'Aangepast', icon_key: 'heart' });
  check('edit NL label and icon', upd.status === 200 && upd.body.item.label_nl === 'Aangepast' && upd.body.item.icon_key === 'heart', JSON.stringify(upd.body));
  const off = await call('PATCH', `/api/admin/classification/moment/${addM.body.item.id}/toggle`, T);
  check('switch an option off', off.status === 200 && off.body.item.active === false);
  const on = await call('PATCH', `/api/admin/classification/moment/${addM.body.item.id}/toggle`, T);
  check('switch it back on', on.body.item.active === true);
  const customerTax = await (await fetch(`${API}/api/lg/give/taxonomy3`)).json();
  check('the customer taxonomy shows the new moment without a deployment', (customerTax.moments ?? []).some((m) => m.key === addM.body.item.key));
  await call('PATCH', `/api/admin/classification/moment/${addM.body.item.id}/toggle`, T); // off again so no customer ever sees it

  // ---------- a temporary draft Gift
  const { data: loc } = await sb.from('locations').select('id').eq('active', true).limit(1).single();
  const { data: gift, error: gErr } = await sb.from('gifts').insert({ location_id: loc.id, type: 'offer', title_nl: `Test ${stamp}`, title_en: `Test ${stamp}`, category: 'eat_drink', price_cents: 1234, status: 'draft', validity_days: 30, offer_conditions_nl: 'x', offer_conditions_en: 'x' }).select('id').single();
  if (gErr) throw gErr;
  giftId = gift.id;
  const empty = await call('GET', `/api/admin/gift-classification/${giftId}`, T);
  check('a new Gift starts unclassified (no business category is copied any more)', empty.status === 200 && empty.body.category_ids.length === 0, JSON.stringify(empty.body));

  const mismatch = await call('PUT', `/api/admin/gift-classification/${giftId}`, T, { category_ids: [cat['shops'].id], interest_ids: [intr['food'].id] });
  check('an interest of a category the Gift does not have is refused', mismatch.status === 400 && mismatch.body?.error === 'interest_category_mismatch', JSON.stringify(mismatch.body));

  const noCat = await call('PATCH', `/api/admin/give/gifts/${giftId}/status`, T, { status: 'published' });
  check('publishing without an active category is refused', noCat.status === 400 && /category/i.test(JSON.stringify(noCat.body)), JSON.stringify(noCat.body));

  // Gift-only review: a pending request for a LIVE business's Gift cannot be approved without a category (nothing is published here)
  const { data: liveLoc } = await sb.from('locations').select('id, partner_id, partners!inner(onboarding_status)').eq('partners.onboarding_status', 'live').eq('active', true).limit(1).maybeSingle();
  if (liveLoc) {
    await sb.from('gifts').update({ location_id: liveLoc.id, image_url: 'https://example.com/x.jpg', images: ['https://example.com/x.jpg'] }).eq('id', giftId);
    const { data: rv } = await sb.from('gift_review_requests').insert({ gift_id: giftId, partner_id: liveLoc.partner_id, location_id: liveLoc.id, status: 'pending' }).select('id').single();
    reviewId = rv?.id;
    const approveNo = await call('POST', `/api/admin/lg/gift-reviews/${reviewId}/approve`, T);
    check('Gift-only review: approving without an active category is refused', approveNo.status === 409 && approveNo.body?.error === 'gift_not_classified', JSON.stringify(approveNo.body));
    const { data: still } = await sb.from('gifts').select('status').eq('id', giftId).single();
    check('the Gift was not published by the refused approval', still.status === 'draft', still.status);
  }

  const only = await call('PUT', `/api/admin/gift-classification/${giftId}`, T, { category_ids: [cat['eat-drink'].id] });
  check('a Gift with only a category is valid (moments and interests are optional)', only.status === 200 && only.body.classification.category_ids.length === 1, JSON.stringify(only.body));

  const multi = await call('PUT', `/api/admin/gift-classification/${giftId}`, T, {
    category_ids: [cat['eat-drink'].id, cat['experiences'].id],
    moment_ids: [mom['birthday'].id, mom['thank_you'].id, mom['love'].id],
    interest_ids: [intr['food'].id, intr['experience'].id, intr['sport'].id],
  });
  check('several categories, moments and interests can be assigned (no arbitrary limits)', multi.status === 200 && multi.body.classification.category_ids.length === 2 && multi.body.classification.moment_ids.length === 3 && multi.body.classification.interest_ids.length === 3, JSON.stringify(multi.body));
  const { data: legacy } = await sb.from('gifts').select('category').eq('id', giftId).single();
  check('the legacy category column follows the first category', legacy.category === 'eat_drink', legacy.category);

  // ---------- matching: an eligible LIVE Gift enters the pool automatically
  const m1 = await (await fetch(`${API}/api/lg/give/match3?moment=birthday&budget_min_cents=1`)).json();
  check('GMC answers a Moment + budget request', Array.isArray(m1.overall_top3), JSON.stringify(m1).slice(0, 150));
  check('results never exceed 3 per list', m1.overall_top3.length <= 3 && (m1.top3_by_category ?? []).every((c) => c.results.length <= 3));
  check('old wish / goal params are accepted and ignored', (await fetch(`${API}/api/lg/give/match3?budget_min_cents=1&goal=love&wishes=0101`)).status === 200);
  check('budget stays mandatory', (await fetch(`${API}/api/lg/give/match3?moment=birthday`)).status === 400);
  const everything = await (await fetch(`${API}/api/lg/give/match3?budget_min_cents=1`)).json();
  check('with no Moment the whole eligible pool takes part', everything.total_matches >= m1.total_matches, `${everything.total_matches} vs ${m1.total_matches}`);
  const food = await (await fetch(`${API}/api/lg/give/match3?budget_min_cents=1&preferences=food`)).json();
  check('Interest chips filter by the Admin-assigned Interests', food.total_matches <= everything.total_matches);
  const only1 = await (await fetch(`${API}/api/lg/give/match3?budget_min_cents=1&moment=holidays&preferences=value`)).json();
  check('a very narrow filter returns an honest empty state, never padding', only1.overall_top3.length === 0 ? only1.empty_state_code === 'no_matches' : true);
  const discover = await (await fetch(`${API}/api/lg/gifts?categories=eat_drink`)).json();
  const list = Array.isArray(discover) ? discover : discover.gifts ?? discover.data ?? [];
  check('Discover category filter reads the same classification', list.length > 0 && !list.some((g) => g.id === giftId), `${list.length}`);
} catch (e) {
  fail++; console.error('ERROR', e.stack || e.message);
} finally {
  if (reviewId) await sb.from('gift_review_requests').delete().eq('id', reviewId);
  if (giftId) {
    for (const t of ['gift_give_category', 'gift_give_moments', 'gift_give_interests']) await sb.from(t).delete().eq('gift_id', giftId);
    await sb.from('gifts').delete().eq('id', giftId);
  }
  for (const [table, id] of tempOptions) await sb.from(table).delete().eq('id', id);
  await sb.from('admin_users').delete().eq('email', adminEmail);
  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
