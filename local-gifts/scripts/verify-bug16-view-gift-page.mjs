// Review #16 - "View Gift Page" on Business Gift Detail + protected preview of unpublished Gifts.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 160) : ''}`); };
const stamp = Date.now();
const email = `smoke.bug16.${stamp}@example.com`;
const pw = 'Bug16Owner!234';
const otherEmail = `smoke.bug16b.${stamp}@example.com`;
let partnerId, profileId, locationId, otherId;
const gifts = {};
const login = async (e, p) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const get = async (path, token) => {
  const r = await fetch(API + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const browser = await chromium.launch();
try {
  const cats = await (await fetch(`${API}/api/categories`)).json();
  const reg = await (await fetch(`${API}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerName: 'Owner', email, password: pw, businessName: `[SMOKE TEST] Bug16 ${stamp}`, category: cats.find((c) => c.is_active).name, address: 'Grote Markt 1, Haarlem', phone: '+31612345678', lat: 52.3811, lng: 4.6368, termsAccepted: true, locale: 'en' }),
  })).json();
  ({ profileId, partnerId, locationId } = reg);
  await db.auth.admin.updateUserById(profileId, { email_confirm: true });
  await db.from('partners').update({ onboarding_status: 'live', onboarding_live_celebrated_at: new Date().toISOString() }).eq('id', partnerId);
  await db.from('locations').update({ active: true, description_nl: 'x', description_en: 'x' }).eq('id', locationId);
  // a live business has the Gifts capability and an active subscription
  await db.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true });
  await db.from('lg_subscriptions').insert({ partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900, mollie_customer_id: 'cst_smoke16', billing_start_date: new Date().toISOString(), current_period_end: new Date(Date.now() + 365 * 86400000).toISOString() });
  const mk = async (status, title) => (await db.from('gifts').insert({ location_id: locationId, status, type: 'offer', category: 'eat_drink', title_nl: title, title_en: title, description_nl: 'd', description_en: 'd', price_cents: 2500, validity_days: 365, offer_conditions_nl: 'c', offer_conditions_en: 'c' }).select('id').single()).data.id;
  gifts.draft = await mk('draft', 'Secret Unreleased Draft');
  gifts.pub = await mk('published', 'Live Published Gift');
  const o = await db.auth.admin.createUser({ email: otherEmail, password: pw, email_confirm: true });
  otherId = o.data.user.id;
  await db.from('profiles').upsert({ id: otherId, name: 'Other', email: otherEmail, locale: 'en' });

  const ownerTok = await login(email, pw);
  const otherTok = await login(otherEmail, pw);
  let r = await get(`/api/lg/gifts/${gifts.draft}?allow_unavailable=1`);
  check('PUBLIC: an unpublished Gift is NOT readable by id, even with allow_unavailable (was leaking)', r.status === 404, r.status);
  r = await get(`/api/lg/gifts/${gifts.draft}?allow_unavailable=1&preview=1`);
  check('PUBLIC: preview=1 without signing in -> 404', r.status === 404, r.status);
  r = await get(`/api/lg/gifts/${gifts.draft}?allow_unavailable=1&preview=1`, otherTok);
  check('Another signed-in account: preview=1 -> 404 (not the owner)', r.status === 404, r.status);
  r = await get(`/api/lg/gifts/${gifts.draft}?allow_unavailable=1&preview=1`, ownerTok);
  check('Owning business: preview=1 -> 200 flagged is_preview', r.status === 200 && r.json.is_preview === true && /Secret/.test(r.json.title_en), r.status);
  r = await get(`/api/lg/gifts/${gifts.draft}?allow_unavailable=1`, ownerTok);
  check('Owner WITHOUT preview=1 still gets the public behaviour (404)', r.status === 404, r.status);
  r = await get(`/api/lg/gifts/${gifts.pub}`);
  check('PUBLIC: a published Gift is still readable by everyone', r.status === 200 && !r.json.is_preview, r.status);

  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(pw);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });

  const cases = [
    ['PUBLISHED', gifts.pub, false, 'Live Published Gift'],
    ['UNPUBLISHED (draft)', gifts.draft, true, 'Secret Unreleased Draft'],
  ];
  for (const [label, id, expectPreview, expectTitle] of cases) {
    await page.goto(`${BASE}/business/gifts/${id}`, { waitUntil: 'load', timeout: 180000 });
    const btn = page.locator('a', { hasText: /view gift page/i }).first();
    await btn.waitFor({ timeout: 90000 }).catch(async () => { console.log('DEBUG url', page.url(), '|', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300)); throw new Error('button missing'); });
    check(`${label}: "View Gift Page" button is on the Business Gift Detail`, true);
    check(`${label}: it opens in a new tab (target=_blank, noopener)`, (await btn.getAttribute('target')) === '_blank' && /noopener/.test(await btn.getAttribute('rel')));
    const href = await btn.getAttribute('href');
    check(`${label}: exact customer-facing URL (${href})`, href === (expectPreview ? `/gift/${id}?preview=1` : `/gift/${id}`));
    const dashUrl = page.url();
    const [popup] = await Promise.all([ctx.waitForEvent('page'), btn.click()]);
    await popup.waitForLoadState('load', { timeout: 180000 });
    await popup.waitForTimeout(5000);
    const t = await popup.locator('body').innerText();
    check(`${label}: new tab shows the Gift page (${expectTitle})`, t.includes(expectTitle), t.replace(/\n+/g, ' ').slice(0, 80));
    check(`${label}: preview banner ${expectPreview ? 'shown' : 'not shown'}`, expectPreview ? /Preview/.test(t) : !/Preview — only/.test(t));
    check(`${label}: the dashboard tab stayed where it was`, page.url() === dashUrl);
    await popup.close();
  }

  const anonCtx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const anon = await anonCtx.newPage();
  await anon.goto(`${BASE}/gift/${gifts.draft}?preview=1`, { waitUntil: 'load', timeout: 180000 });
  await anon.waitForTimeout(5000);
  const at = await anon.locator('body').innerText();
  check('Anonymous visitor opening the preview link sees "Gift not found" (no data)', /Gift not found/i.test(at) && !/Secret Unreleased/.test(at), at.replace(/\n+/g, ' ').slice(0, 70));
} catch (e) {
  fail++;
  console.log('ERROR', e);
} finally {
  await browser.close();
  const steps = [
    () => db.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId),
    () => db.from('gifts').delete().eq('location_id', locationId),
    () => db.from('business_capabilities').delete().eq('partner_id', partnerId),
    () => db.from('lg_subscriptions').delete().eq('partner_id', partnerId),
    () => db.from('lg_notification_preferences').delete().eq('partner_id', partnerId),
    () => db.from('locations').delete().eq('partner_id', partnerId),
    () => db.from('partners').delete().eq('id', partnerId),
    () => db.from('profile_roles').delete().eq('profile_id', profileId),
    () => db.from('profiles').delete().in('id', [profileId, otherId].filter(Boolean)),
    () => db.auth.admin.deleteUser(profileId),
    () => (otherId ? db.auth.admin.deleteUser(otherId) : null),
  ];
  for (const s of steps) {
    try { const x = await s(); if (x && x.error) console.log('cleanup warning:', x.error.message); } catch (e) { console.log('cleanup warning:', e.message); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
}
