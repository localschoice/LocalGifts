// Review #12 (Give Wishes management) + #20 (Gift Attributes 2.0) - live API verification.
// Real admin JWT, real dev backend + Supabase. Creates [SMOKE TEST] rows and removes them afterwards.
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = process.env.API || 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 180) : ''}`); };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id,email').limit(1).single();
const token = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
const call = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* 204 */ }
  return { status: res.status, data };
};
const publicTax = async () => (await (await fetch(`${API}/api/lg/give/taxonomy`)).json());

const cleanup = [];
let wishA, wishB, group, attrA, attrB;
const gift = (await supabaseAdmin.from('gifts').select('id, location_id').eq('status', 'published').limit(1).single()).data;
const giftsBefore = {
  wishes: (await supabaseAdmin.from('gift_give_wishes').select('wish_key').eq('gift_id', gift.id)).data.map((r) => r.wish_key),
  attrs: (await supabaseAdmin.from('gift_attributes').select('attribute_id').eq('gift_id', gift.id)).data.map((r) => r.attribute_id),
};

try {
  // ───── #12 wishes
  console.log('\n=== #12 wishes ===');
  let tax = await publicTax();
  check('The 10 original wishes are admin-managed rows (with ids) in the public taxonomy', tax.wishes.length >= 10 && tax.wishes.every((w) => w.id && w.key), tax.wishes.length);
  const orig = tax.wishes.find((w) => w.key === 'hobby');
  check('Original keys are preserved (existing Gift mappings keep working)', !!orig && orig.system_key === 'hobby');

  let r = await call('POST', '/api/admin/give/taxonomy', { group: 'wish', label_en: '[SMOKE TEST] Wish A', label_nl: '[SMOKE TEST] Wens A', icon_key: 'heart' });
  check('Create a new wish', r.status === 201 && r.data.group === 'wish', r.status + ' ' + JSON.stringify(r.data).slice(0, 80));
  wishA = r.data; cleanup.push(wishA.id);
  r = await call('POST', '/api/admin/give/taxonomy', { group: 'wish', label_en: '[SMOKE TEST] Wish B', label_nl: '[SMOKE TEST] Wens B', icon_key: 'gift' });
  wishB = r.data; cleanup.push(wishB.id);

  tax = await publicTax();
  check('The new wish shows up in Give (public taxonomy) without a deploy', tax.wishes.some((w) => w.id === wishA.id && w.key === wishA.system_key));

  r = await call('PUT', `/api/admin/give/taxonomy/${wishA.id}`, { label_en: '[SMOKE TEST] Wish A renamed', label_nl: '[SMOKE TEST] Wens A hernoemd', icon_key: 'sparkles', expected_updated_at: wishA.updated_at });
  check('Rename a wish (labels + icon)', r.status === 200 && r.data.label_en.includes('renamed'));
  check('system_key (stable id) did not change on rename', r.data.system_key === wishA.system_key);
  wishA = r.data;
  tax = await publicTax();
  check('The rename is reflected in the public taxonomy', tax.wishes.find((w) => w.id === wishA.id)?.label_en.includes('renamed'));

  // tag a Gift with the new wish via the admin Gift endpoint, then check Gift Detail + matching
  r = await call('PUT', `/api/admin/give/gifts/${gift.id}/wishes`, { wish_keys: [wishA.system_key] });
  check('Admin can tag a Gift with the NEW wish', r.status === 200 && r.data.give_settings.wishes.includes(wishA.system_key), r.status + ' ' + JSON.stringify(r.data).slice(0, 80));
  const resp = await (await fetch(`${API}/api/lg/give/results?route=unsure&budget=any&wishes=${wishA.system_key}`)).json();
  check('Give matching uses the new wish (Gift appears, tagged as matched)', resp.results?.some((g) => g.gift_id === gift.id && g.matched_wish === wishA.system_key), JSON.stringify((resp.results ?? []).map((g) => g.matched_wish)));

  // reorder: put B before A
  r = await call('PATCH', '/api/admin/give/taxonomy/reorder', { group: 'wish', ids: [wishB.id, wishA.id] });
  check('Reorder wishes', r.status === 200);

  // deactivate A -> hidden from Give, but the Gift keeps its tag
  r = await call('PATCH', `/api/admin/give/taxonomy/${wishA.id}/toggle`);
  check('Deactivate (archive) a wish', r.status === 200 && r.data.active === false);
  tax = await publicTax();
  check('A deactivated wish disappears from Give', !tax.wishes.some((w) => w.id === wishA.id));
  const stillTagged = (await supabaseAdmin.from('gift_give_wishes').select('wish_key').eq('gift_id', gift.id)).data.map((x) => x.wish_key);
  check('...but Gifts keep the (archived) assignment - no history lost', stillTagged.includes(wishA.system_key));
  const resp2 = await call('GET', `/api/lg/give/results?route=unsure&budget=any&wishes=${wishA.system_key}`);
  check('A saved selection of an archived wish does not break Give (ignored, not an error)', resp2.status === 200, resp2.status);
  r = await call('DELETE', `/api/admin/give/taxonomy/${wishA.id}`);
  check('A referenced wish cannot be deleted (409 + count)', r.status === 409 && r.data.reference_count >= 1, r.status + ' ' + JSON.stringify(r.data));

  // reassign A -> B
  r = await call('POST', `/api/admin/give/taxonomy/${wishA.id}/reassign`, { to_id: wishB.id });
  check('Reassign all Gifts of one wish to another', r.status === 200 && r.data.moved >= 1, JSON.stringify(r.data));
  const afterMove = (await supabaseAdmin.from('gift_give_wishes').select('wish_key').eq('gift_id', gift.id)).data.map((x) => x.wish_key);
  check('The Gift now carries the target wish and no longer the old one', afterMove.includes(wishB.system_key) && !afterMove.includes(wishA.system_key));
  r = await call('DELETE', `/api/admin/give/taxonomy/${wishA.id}`);
  check('After reassigning, the old wish can be deleted', r.status === 204, r.status);
  cleanup.splice(cleanup.indexOf(wishA.id), 1);

  // ───── #20 attributes
  console.log('\n=== #20 attributes ===');
  tax = await publicTax();
  const groups = tax.attribute_groups;
  check('The 7 seeded groups exist (Met wie? ... Soort cadeau)', groups.length >= 7 && ['Met wie?', 'Sfeer', 'Beleving', 'Interesse', 'Waar?', 'Planning', 'Soort cadeau'].every((l) => groups.some((g) => g.label_nl === l)), groups.map((g) => g.label_nl).join('|'));
  const counts = Object.fromEntries(groups.map((g) => [g.label_nl, g.attributes.length]));
  check('Seeded option counts match the brief', counts['Met wie?'] === 6 && counts['Sfeer'] === 4 && counts['Beleving'] === 4 && counts['Interesse'] === 9 && counts['Waar?'] === 4 && counts['Planning'] === 5 && counts['Soort cadeau'] === 5, JSON.stringify(counts));

  r = await call('POST', '/api/admin/give/taxonomy', { group: 'attribute_group', label_en: '[SMOKE TEST] Group', label_nl: '[SMOKE TEST] Groep', icon_key: 'sparkles' });
  check('Create an attribute group', r.status === 201, r.status + ' ' + JSON.stringify(r.data).slice(0, 80));
  group = r.data; cleanup.push(group.id);
  r = await call('POST', '/api/admin/give/taxonomy', { group: 'attribute', attribute_group_id: group.id, label_en: '[SMOKE TEST] Attr 1', label_nl: '[SMOKE TEST] Attr 1', show_in_give: true });
  check('Create an attribute in that group', r.status === 201 && r.data.attribute_group_id === group.id && r.data.show_in_give === true);
  attrA = r.data; cleanup.unshift(attrA.id);
  r = await call('POST', '/api/admin/give/taxonomy', { group: 'attribute', attribute_group_id: group.id, label_en: '[SMOKE TEST] Attr 2', label_nl: '[SMOKE TEST] Attr 2', show_in_give: false });
  attrB = r.data; cleanup.unshift(attrB.id);
  r = await call('POST', '/api/admin/give/taxonomy', { group: 'attribute', label_en: 'x', label_nl: 'x' });
  check('An attribute without a group is rejected (400)', r.status === 400);

  tax = await publicTax();
  const g2 = tax.attribute_groups.find((g) => g.id === group.id);
  check('New group/attributes appear in the public taxonomy with show_in_give', g2?.attributes.length === 2 && g2.attributes.find((a) => a.id === attrA.id)?.show_in_give === true && g2.attributes.find((a) => a.id === attrB.id)?.show_in_give === false);

  r = await call('PUT', `/api/admin/give/taxonomy/${attrB.id}`, { label_en: '[SMOKE TEST] Attr 2', label_nl: '[SMOKE TEST] Attr 2', show_in_give: true, expected_updated_at: attrB.updated_at });
  check('Edit "Show in Give"', r.status === 200 && r.data.show_in_give === true);
  attrB = r.data;

  // Assign to a Gift (Admin) - no max
  const manyIds = [attrA.id, attrB.id, ...tax.attribute_groups.find((g) => g.system_key === 'attrgrp_with_whom').attributes.map((a) => a.id)];
  r = await call('PUT', `/api/admin/give/gifts/${gift.id}/attributes`, { attribute_ids: manyIds });
  check('Admin assigns many attributes to a Gift (no cap)', r.status === 200 && r.data.give_settings.attributes.length === manyIds.length, r.status + ' ' + JSON.stringify(r.data).slice(0, 80));
  r = await call('PUT', `/api/admin/give/gifts/${gift.id}/attributes`, { attribute_ids: ['00000000-0000-4000-8000-000000000000'] });
  check('An unknown attribute id is rejected', r.status === 400);

  // public Gift Detail + Store overview
  const detail = await (await fetch(`${API}/api/lg/gifts/${gift.id}`)).json();
  const dg = (detail.attributes ?? []).find((g) => g.id === group.id);
  check('Gift Detail returns the active attributes, grouped', !!dg && dg.attributes.length === 2, JSON.stringify((detail.attributes ?? []).map((g) => g.label_nl)));
  const place = await (await fetch(`${API}/api/lg/locations/${gift.location_id}`)).json();
  const pg = (place.attributes ?? []).find((g) => g.id === group.id);
  check('Store Overview aggregates the attributes of LIVE Gifts (grouped, de-duplicated)', !!pg && pg.attributes.length === 2, JSON.stringify((place.attributes ?? []).map((g) => g.label_nl + ':' + g.attributes.length)));
  const allIds = (place.attributes ?? []).flatMap((g) => g.attributes.map((a) => a.id));
  check('...with no duplicates', new Set(allIds).size === allIds.length);

  // deactivate attr A -> disappears from Gift Detail/Store but stays assigned
  r = await call('PATCH', `/api/admin/give/taxonomy/${attrA.id}/toggle`);
  const detail2 = await (await fetch(`${API}/api/lg/gifts/${gift.id}`)).json();
  const dg2 = (detail2.attributes ?? []).find((g) => g.id === group.id);
  check('A deactivated attribute leaves Gift Detail/Store', dg2?.attributes.length === 1);
  const kept = (await supabaseAdmin.from('gift_attributes').select('attribute_id').eq('gift_id', gift.id)).data.map((x) => x.attribute_id);
  check('...but the Gift keeps the assignment (no historical loss)', kept.includes(attrA.id));

  // Give matching by the same ids
  const resp3 = await (await fetch(`${API}/api/lg/give/results?route=unsure&budget=any&attributes=${attrB.id}`)).json();
  const hit = (resp3.results ?? []).find((g) => g.gift_id === gift.id);
  check('Give ranks a Gift by matching attribute ids and returns only the MATCHED attribute', !!hit && hit.matched_attributes.length === 1 && hit.matched_attributes[0].id === attrB.id, JSON.stringify(hit?.matched_attributes));
  check('Results show matched attributes only (never the whole list)', (resp3.results ?? []).every((g) => g.matched_attributes.every((a) => a.id === attrB.id)));
  const topIsMatch = (resp3.results ?? [])[0]?.gift_id === gift.id;
  check('A Gift matching the chosen attribute ranks ahead of non-matching Gifts', topIsMatch, (resp3.results ?? []).map((g) => g.matched_attributes.length).join(','));

  // delete group blocked while it has attributes
  r = await call('DELETE', `/api/admin/give/taxonomy/${group.id}`);
  check('A group with attributes cannot be deleted (409)', r.status === 409);
} finally {
  // restore the Gift's original tags and remove everything created here
  await supabaseAdmin.from('gift_give_wishes').delete().eq('gift_id', gift.id);
  if (giftsBefore.wishes.length) await supabaseAdmin.from('gift_give_wishes').insert(giftsBefore.wishes.map((wish_key) => ({ gift_id: gift.id, wish_key })));
  await supabaseAdmin.from('gift_attributes').delete().eq('gift_id', gift.id);
  if (giftsBefore.attrs.length) await supabaseAdmin.from('gift_attributes').insert(giftsBefore.attrs.map((attribute_id) => ({ gift_id: gift.id, attribute_id })));
  for (const id of cleanup) {
    const { error } = await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', id);
    if (error) console.log('cleanup warning', id, error.message);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
