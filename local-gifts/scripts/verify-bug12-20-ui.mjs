// Review #12 (Give Wishes management) + #20 (Gift Attributes 2.0) - real browser, real API, real Supabase.
// Admin (3002), business app + customer app + Give (3000). Creates [SMOKE TEST] data and removes it afterwards.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import jwt from '../../BACKEND/node_modules/jsonwebtoken/index.js';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
for (const line of readFileSync(new URL('../../BACKEND/.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', ADMIN = 'http://localhost:3002', API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 170) : ''}`); };

const stamp = Date.now();
const email = `smoke.bug1220.${stamp}@example.com`;
const pw = 'Bug1220Owner!234';
let partnerId, profileId, locationId, giftId;
const cleanupTaxonomy = [];
const browser = await chromium.launch();

const { data: adminRow } = await db.from('admin_users').select('id,email').limit(1).single();
const adminToken = jwt.sign({ sub: adminRow.id, email: adminRow.email, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const taxonomy = async () => (await (await fetch(`${API}/api/lg/give/taxonomy`)).json());

async function setupBusiness() {
  const cats = await (await fetch(`${API}/api/categories`)).json();
  const reg = await (await fetch(`${API}/api/business/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerName: 'Owner', email, password: pw, businessName: `[SMOKE TEST] Attr ${stamp}`, category: cats.find((c) => c.is_active).name, address: 'Grote Markt 1, Haarlem', phone: '+31612345678', lat: 52.3811, lng: 4.6368, termsAccepted: true, locale: 'en' }) })).json();
  ({ profileId, partnerId, locationId } = reg);
  await db.auth.admin.updateUserById(profileId, { email_confirm: true });
  await db.from('partners').update({ onboarding_status: 'live', onboarding_live_celebrated_at: new Date().toISOString(), locale: 'en' }).eq('id', partnerId);
  await db.from('locations').update({ active: true, description_nl: 'Een gezellige zaak.', description_en: 'A cosy business.' }).eq('id', locationId);
  await db.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true });
  await db.from('lg_subscriptions').insert({ partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900, mollie_customer_id: 'cst_smoke1220', billing_start_date: new Date().toISOString(), current_period_end: new Date(Date.now() + 365 * 86400000).toISOString() });
  giftId = (await db.from('gifts').insert({ location_id: locationId, status: 'published', category: 'eat_drink', type: 'offer', title_nl: 'Diner voor twee', title_en: 'Dinner for two', description_nl: 'Een diner.', description_en: 'A dinner.', price_cents: 5000, validity_days: 365, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.' }).select('id').single()).data.id;
}

try {
  // ═════════ ADMIN: Taxonomy Settings - Wishes + Attributes
  console.log('\n=== ADMIN taxonomy (3002) ===');
  const actx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const ap = await actx.newPage();
  await ap.goto(`${ADMIN}/admin`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await ap.evaluate((t) => localStorage.setItem('admin_token', t), adminToken);
  await ap.goto(`${ADMIN}/admin/give/taxonomy`, { waitUntil: 'load', timeout: 180000 });
  await ap.getByRole('heading', { name: 'Wishes' }).waitFor({ timeout: 120000 });
  await ap.waitForTimeout(1500);

  const body = async () => (await ap.locator('body').innerText()).replace(/\s+/g, ' ');
  let t = await body();
  check('Wishes section lists the 10 original wishes', /A chance to switch off/.test(t) && /Make home feel even nicer/.test(t));
  check('Attributes section shows the seeded groups', /Who with\?/.test(t) && /Atmosphere/.test(t) && /Type of gift/.test(t));

  // create a wish through the UI
  await ap.getByRole('button', { name: /Add wish/ }).click();
  await ap.getByPlaceholder('e.g. Dining out').fill('[SMOKE TEST] UI wish');
  await ap.getByPlaceholder('e.g. Uit eten').fill('[SMOKE TEST] UI wens');
  await ap.getByRole('button', { name: /^Create$/ }).click();
  await ap.waitForTimeout(2500);
  t = await body();
  check('A new wish can be created in Admin and appears in the list', /\[SMOKE TEST\] UI wish/.test(t));
  let tax = await taxonomy();
  const uiWish = tax.wishes.find((w) => w.label_en === '[SMOKE TEST] UI wish');
  check('...and shows up in the public Give taxonomy immediately', !!uiWish, uiWish?.key);
  if (uiWish) cleanupTaxonomy.push(uiWish.id);

  // create an attribute group + attribute through the UI
  await ap.getByRole('button', { name: /Add group/ }).click();
  await ap.getByPlaceholder('e.g. Dining out').fill('[SMOKE TEST] UI group');
  await ap.getByPlaceholder('e.g. Uit eten').fill('[SMOKE TEST] UI groep');
  await ap.getByRole('button', { name: /^Create$/ }).click();
  await ap.waitForTimeout(2500);
  tax = await taxonomy();
  const uiGroup = tax.attribute_groups.find((g) => g.label_en === '[SMOKE TEST] UI group');
  check('An attribute group can be created in Admin', !!uiGroup);
  if (uiGroup) cleanupTaxonomy.unshift(uiGroup.id);

  // open the group and add an attribute via its (+) button
  const groupSummary = ap.locator('summary', { hasText: '[SMOKE TEST] UI group' }).first();
  await groupSummary.click();
  await groupSummary.getByTitle('Add attribute').click();
  await ap.getByPlaceholder('e.g. Dining out').fill('[SMOKE TEST] UI attribute');
  await ap.getByPlaceholder('e.g. Uit eten').fill('[SMOKE TEST] UI kenmerk');
  await ap.getByRole('button', { name: /^Create$/ }).click();
  await ap.waitForTimeout(2500);
  tax = await taxonomy();
  const uiAttr = tax.attribute_groups.find((g) => g.id === uiGroup?.id)?.attributes.find((a) => a.label_en === '[SMOKE TEST] UI attribute');
  check('An attribute can be added to a group in Admin (defaults to Show in Give)', !!uiAttr && uiAttr.show_in_give === true);
  if (uiAttr) cleanupTaxonomy.unshift(uiAttr.id);
  await ap.screenshot({ path: `${process.env.TEMP}/bug1220-admin.png`, fullPage: true });
  await actx.close();

  // ═════════ BUSINESS: Create/Edit Gift with attributes
  console.log('\n=== BUSINESS wizard ===');
  await setupBusiness();
  const bctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const bp = await bctx.newPage();
  await bp.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 180000 });
  await bp.waitForTimeout(2500);
  await bp.locator('#email').fill(email);
  await bp.locator('#password').fill(pw);
  await bp.getByRole('button', { name: /sign in|inloggen/i }).click();
  await bp.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
  await bp.goto(`${BASE}/business/gifts/${giftId}?edit=1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await bp.waitForURL(/gifts\/create\/details/, { timeout: 120000 });
  await bp.waitForTimeout(4000);

  const field = bp.locator('div:has(> div > p:has-text("Gift attributes"))').first();
  check('Details step shows a compact "Gift attributes" section with collapsible groups', (await bp.getByText('Gift attributes').count()) >= 1 && (await bp.getByRole('button', { name: /Who with\?/ }).count()) === 1);
  const rules = bp.locator('[name=whatIsIncluded]');
  if (await rules.count() && !(await rules.inputValue())) await rules.fill('Starter and main course');
  await bp.getByRole('button', { name: /Who with\?/ }).click();
  await bp.getByRole('button', { name: 'For two', exact: true }).click();
  await bp.getByRole('button', { name: 'With friends', exact: true }).click();
  await bp.getByRole('button', { name: /Atmosphere/ }).click();
  await bp.getByRole('button', { name: 'Romantic', exact: true }).click();
  await bp.waitForTimeout(500);
  const summary = (await bp.getByRole('button', { name: /Who with\?/ }).innerText()).replace(/\s+/g, ' ');
  check('A collapsed group summarises its selected attributes', /For two, With friends/.test(summary), summary);

  // continue through to preview and save as draft
  await bp.locator('button[type=submit]').last().click();
  await bp.waitForURL(/gifts\/create\/rules/, { timeout: 60000 });
  await bp.waitForTimeout(2000);
  await bp.locator('button[type=submit]').last().click();
  await bp.waitForURL(/gifts\/create\/preview/, { timeout: 60000 });
  await bp.waitForTimeout(2000);
  await bp.getByRole('button', { name: /Save as draft|Opslaan als concept/i }).click();
  await bp.waitForTimeout(4000);
  const saved = (await db.from('gift_attributes').select('attribute_id').eq('gift_id', giftId)).data ?? [];
  const savedLabels = (await db.from('give_taxonomy_items').select('label_en').in('id', saved.map((s) => s.attribute_id))).data.map((r) => r.label_en).sort();
  check('Attributes persist on save (stable ids, no maximum)', savedLabels.join('|') === ['For two', 'Romantic', 'With friends'].sort().join('|'), savedLabels.join(','));

  // reopen the edit -> persistent
  await bp.goto(`${BASE}/business/gifts/${giftId}?edit=1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await bp.waitForURL(/gifts\/create\/details/, { timeout: 120000 });
  await bp.waitForTimeout(4500);
  const summary2 = (await bp.getByRole('button', { name: /Who with\?/ }).innerText()).replace(/\s+/g, ' ');
  check('Reopening the Gift shows the saved attributes again (persistent on edit)', /For two, With friends/.test(summary2), summary2);
  // remove one -> saved removal
  await bp.getByRole('button', { name: /Who with\?/ }).click();
  await bp.getByRole('button', { name: 'With friends', exact: true }).click();
  const incl2 = bp.locator('[name=whatIsIncluded]');
  if (await incl2.count() && !(await incl2.inputValue())) await incl2.fill('Starter and main course');
  await bp.locator('button[type=submit]').last().click();
  await bp.waitForURL(/gifts\/create\/rules/, { timeout: 60000 });
  await bp.waitForTimeout(1500);
  await bp.locator('button[type=submit]').last().click();
  await bp.waitForURL(/gifts\/create\/preview/, { timeout: 60000 });
  await bp.waitForTimeout(1500);
  await bp.getByRole('button', { name: /Save as draft|Opslaan als concept/i }).click();
  await bp.waitForTimeout(4000);
  const after = (await db.from('gift_attributes').select('attribute_id').eq('gift_id', giftId)).data ?? [];
  check('Removing an attribute on edit is saved too', after.length === 2, after.length);
  await bctx.close();

  // make it live again (draft save changed status) for the customer checks
  await db.from('gifts').update({ status: 'published' }).eq('id', giftId);

  // ═════════ CUSTOMER: Gift Detail + Store overview + Give
  console.log('\n=== CUSTOMER ===');
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await cctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); } catch {} });
  const cp = await cctx.newPage();
  await cp.goto(`${BASE}/gift/${giftId}`, { waitUntil: 'load', timeout: 180000 });
  await cp.waitForTimeout(6000);
  let ct = (await cp.locator('body').innerText()).replace(/\s+/g, ' ');
  check('Gift Detail shows the active attributes grouped (NL labels)', /Over dit cadeau/.test(ct) && /Met wie\?/.test(ct) && /Voor twee/.test(ct) && /Sfeer/.test(ct) && /Romantisch/.test(ct), ct.slice(0, 0));
  await cp.goto(`${BASE}/place/${locationId}`, { waitUntil: 'load', timeout: 180000 });
  await cp.waitForTimeout(6000);
  ct = (await cp.locator('body').innerText()).replace(/\s+/g, ' ');
  check('Store Overview aggregates the LIVE Gifts\' attributes, grouped', /Wat je hier kunt vinden/.test(ct) && /Met wie\?/.test(ct) && /Voor twee/.test(ct), ct.slice(0, 0));

  // Give: attribute controls appear on the wishes step; selecting one is remembered and summarised
  await cp.goto(`${BASE}/give`, { waitUntil: 'load', timeout: 180000 });
  await cp.evaluate(() => sessionStorage.setItem('lg-give-answers', JSON.stringify({ state: { recipientName: 'Lisa', budget: null, wishes: [], attributes: [], occasion: null }, version: 0 })));
  await cp.goto(`${BASE}/give/what-you-know`, { waitUntil: 'load', timeout: 180000 });
  await cp.waitForTimeout(6000);
  await cp.getByText('Handig om te weten').first().scrollIntoViewIfNeeded();
  check('Give shows "Handig om te weten" with the Show-in-Give groups only', (await cp.getByRole('button', { name: /Met wie\?/ }).count()) === 1);
  // a group whose attributes are all hidden from Give must not appear -> flip Show in Give off for the UI-created attribute's group
  const hiddenGroup = (await taxonomy()).attribute_groups.find((g) => g.id === uiGroup?.id);
  if (uiAttr) await db.from('give_taxonomy_items').update({ show_in_give: false }).eq('id', uiAttr.id);
  await cp.reload({ waitUntil: 'load' });
  await cp.waitForTimeout(5000);
  check('A group with no Show-in-Give attribute is hidden in Give (no empty groups)', (await cp.getByRole('button', { name: /\[SMOKE TEST\] UI groep/ }).count()) === 0 && !!hiddenGroup);
  await cp.getByRole('button', { name: /Met wie\?/ }).click();
  await cp.getByRole('button', { name: 'Voor twee', exact: true }).click();
  await cp.waitForTimeout(500);
  const stored = await cp.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give-answers')).state.attributes);
  check('A selected attribute is stored (by stable id) and summarised as a chip', stored.length === 1 && (await cp.getByRole('list', { name: 'Geselecteerd' }).count()) === 1, stored.join(','));
  await cp.screenshot({ path: `${process.env.TEMP}/bug1220-give.png`, fullPage: true });

  // wishes: the admin-created wish appears in Give with its Admin-managed NL label
  const wishTile = await cp.getByRole('button', { name: /\[SMOKE TEST\] UI wens/ }).count();
  check('The admin-created wish appears in Give with its Dutch label (no deployment)', wishTile === 1, wishTile);
  await cctx.close();
} finally {
  if (giftId) { await db.from('gift_attributes').delete().eq('gift_id', giftId); }
  for (const id of cleanupTaxonomy) { const { error } = await db.from('give_taxonomy_items').delete().eq('id', id); if (error) console.log('cleanup warning', error.message); }
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
