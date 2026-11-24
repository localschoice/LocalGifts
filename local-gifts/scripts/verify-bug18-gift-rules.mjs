// Review #18 - Gift Wizard step 2 (Rules): collapsible Additional settings + multi-row Conditions.
// Real live business, real wizard, real public Gift page. NL (mobile) for the Offer flow, EN (desktop) for the Value flow.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 170) : ''}`); };
const stamp = Date.now();
const email = `smoke.bug18.${stamp}@example.com`;
const pw = 'Bug18Owner!234';
let partnerId, profileId, locationId;
const ids = {};
const browser = await chromium.launch();

const L = {
  nl: { settings: /Extra instellingen/, summaryDefault: /Onbeperkt verkopen · Geen einddatum · Geen voorwaarden/, add: /Voorwaarde toevoegen/, remove: 'Voorwaarde verwijderen', cond: 'Voorwaarden', partialValue: /Gedeeltelijk gebruiken[\s\S]*Altijd aan/, partialOffer: /Gedeeltelijk gebruiken[\s\S]*Niet beschikbaar/, valid: /Geldig voor/i, usable: /Kan gebruikt worden voor|Te gebruiken voor/i, three: /3 voorwaarden/ },
  en: { settings: /Additional settings/, summaryDefault: /Unlimited sales · No end date · No conditions/, add: /Add condition/, remove: 'Remove condition', cond: 'Conditions', partialValue: /Partial redemption[\s\S]*Allowed/, partialOffer: /Partial redemption[\s\S]*Not available/, valid: /Valid for/i, usable: /Can be used for/i, three: /3 conditions/ },
};

async function setup() {
  const cats = await (await fetch(`${API}/api/categories`)).json();
  const reg = await (await fetch(`${API}/api/business/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerName: 'Owner', email, password: pw, businessName: `[SMOKE TEST] Bug18 ${stamp}`, category: cats.find((c) => c.is_active).name, address: 'Grote Markt 1, Haarlem', phone: '+31612345678', lat: 52.3811, lng: 4.6368, termsAccepted: true, locale: 'en' }) })).json();
  ({ profileId, partnerId, locationId } = reg);
  await db.auth.admin.updateUserById(profileId, { email_confirm: true });
  await db.from('partners').update({ onboarding_status: 'live', onboarding_live_celebrated_at: new Date().toISOString() }).eq('id', partnerId);
  await db.from('locations').update({ active: true, description_nl: 'Een gezellige zaak.', description_en: 'A cosy business.' }).eq('id', locationId);
  await db.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true });
  await db.from('lg_subscriptions').insert({ partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900, mollie_customer_id: 'cst_smoke18', billing_start_date: new Date().toISOString(), current_period_end: new Date(Date.now() + 365 * 86400000).toISOString() });
  const base = { location_id: locationId, status: 'draft', category: 'eat_drink', description_nl: 'Beschrijving', description_en: 'Description', validity_days: 365 };
  ids.offer = (await db.from('gifts').insert({ ...base, type: 'offer', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 5000, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.' }).select('id').single()).data.id;
  ids.value = (await db.from('gifts').insert({ ...base, type: 'value', title_nl: 'Cadeaubon', title_en: 'Gift voucher', price_cents: 5000, value_cents: 5000, offer_conditions_nl: 'Legacy single condition', offer_conditions_en: 'Legacy single condition' }).select('id').single()).data.id;
}

async function login(ctx, locale) {
  await db.from('partners').update({ locale }).eq('id', partnerId);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(pw);
  await page.getByRole('button', { name: /sign in|inloggen/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
  return page;
}

// open the wizard in edit mode and advance to the Rules step
async function toRules(page, giftId) {
  await page.goto(`${BASE}/business/gifts/${giftId}?edit=1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForURL(/gifts\/create\/details/, { timeout: 120000 });
  await page.waitForTimeout(3500);
  const incl = page.locator('[name=whatIsIncluded]');
  if (await incl.count() && !(await incl.inputValue())) await incl.fill('Voorgerecht en hoofdgerecht');
  await page.locator('button[type=submit]').last().click();
  await page.waitForTimeout(3000);
  if (!/create\/rules/.test(page.url())) console.log('DETAILS ERRORS:', await page.locator('p.text-destructive').allInnerTexts(), await page.locator('input').evaluateAll(e=>e.map(i=>i.name+'='+i.value)));
  await page.waitForURL(/gifts\/create\/rules/, { timeout: 60000 });
  await page.waitForTimeout(2500);
}

try {
  await setup();
  for (const [kind, locale, vp] of [['offer', 'nl', { width: 390, height: 844 }], ['value', 'en', { width: 1200, height: 900 }]]) {
    const t = L[locale];
    console.log(`\n=== ${kind.toUpperCase()} gift, ${locale.toUpperCase()}, ${vp.width}px ===`);
    const ctx = await browser.newContext({ viewport: vp, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
    const page = await login(ctx, locale);
    await toRules(page, ids[kind]);
    const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    let txt = await body();
    await page.screenshot({ path: `${process.env.TEMP}/rules_${kind}_${locale}_closed.png` });

    check('Validity (days) and "can be used for" are always visible', t.valid.test(txt) && t.usable.test(txt));
    check('Partial redemption is shown read-only for this type', (kind === 'value' ? t.partialValue : t.partialOffer).test(txt));
    check('Partial redemption is not an editable control', (await page.locator('input[name*="partial" i], input[name*="parts" i]').count()) === 0);
    const toggle = page.locator('button[aria-controls="rules-additional-settings"]');
    check('"Additional settings" exists and is collapsed by default', (await toggle.count()) === 1 && (await toggle.getAttribute('aria-expanded')) === 'false');
    const initialSummary = (await toggle.innerText()).replace(/\s+/g, ' ');
    if (kind === 'offer') check('Collapsed summary shows the defaults', t.summaryDefault.test(initialSummary), initialSummary);
    else check('Legacy single condition is kept: summary says 1 condition', /1 condition/.test(initialSummary), initialSummary);
    check('Sales limit / Available until / Conditions are inside the collapsed section (not on the page)', (await page.locator('input[type=date]').count()) === 0);

    await toggle.click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.TEMP}/rules_${kind}_${locale}_open.png` });
    check('Expanding reveals Sales limit, Available until and Conditions', (await page.locator('input[type=date]').count()) === 1 && (await page.getByText(t.cond, { exact: true }).count()) >= 1);

    // conditions: start from what's stored, then add rows
    const rowsLocator = page.locator(`input[aria-label^="${t.cond}"]`);
    const startRows = await rowsLocator.count();
    check(`Stored conditions load as rows (${kind === 'value' ? '1 legacy row' : '0 rows'})`, startRows === (kind === 'value' ? 1 : 0), `rows=${startRows}`);
    for (let i = startRows; i < 3; i++) await page.getByRole('button', { name: t.add }).click();
    const inputs = page.locator(`input[aria-label^="${t.cond}"]`);
    check('"+ Add condition" adds independent rows', (await inputs.count()) === 3);
    const texts = ['Not valid on public holidays', '', 'Reservation 24h in advance'];
    if (startRows === 1) texts[0] = 'Legacy single condition'; // keep the loaded one
    for (let i = 0; i < 3; i++) if (i !== 1) await inputs.nth(i).fill(texts[i]); // row 2 stays EMPTY on purpose
    // delete a row and re-add: rows are independent
    await page.getByRole('button', { name: t.remove }).nth(1).click();
    check('A row can be deleted with the x button', (await inputs.count()) === 2);
    await page.getByRole('button', { name: t.add }).click();
    await inputs.nth(2).fill('Only on weekdays'); // third real condition
    await inputs.nth(1).fill('Reservation 24h in advance');
    check('Summary updates live (3 conditions)', t.three.test((await toggle.innerText()).replace(/\s+/g, ' ')), (await toggle.innerText()).replace(/\s+/g, ' '));
    // one empty row on purpose, to prove it's ignored on save
    await page.getByRole('button', { name: t.add }).click();

    // validation inside the collapsed section re-opens it
    await page.locator('input[type=number]').last().fill('-5');
    await toggle.click(); // collapse again
    check('Section collapsed again before submitting', (await toggle.getAttribute('aria-expanded')) === 'false');
    await page.locator('button[type=submit]').last().click();
    await page.waitForTimeout(1200);
    check('Validation error inside the section auto-expands it', (await toggle.getAttribute('aria-expanded')) === 'true');
    check('...and the error message is visible', (await page.locator('.text-destructive:visible').count()) >= 1);
    check('...and we did NOT move to the next step', /gifts\/create\/rules/.test(page.url()));
    await page.locator('input[type=number]').last().fill('');

    // CTA never covers content (mobile): last visible field must end above the CTA bar
    const cta = page.locator('button[type=submit]').last();
    await page.evaluate(() => { for (const el of document.querySelectorAll('*')) { const cs = getComputedStyle(el); if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2) el.scrollTop = el.scrollHeight; } });
    const overlap = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button[type=submit]')].pop().getBoundingClientRect();
      return [...document.querySelectorAll('input, button[aria-expanded]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('form') === false && Math.min(r.bottom, btn.bottom) - Math.max(r.top, btn.top) > 2 && Math.min(r.right, btn.right) - Math.max(r.left, btn.left) > 2 && e !== document.querySelector('button[type=submit]'); }).length;
    });
    check('Continue button is fully visible and does not cover any field when scrolled to the end', overlap === 0 && (await cta.isVisible()));

    // forward -> preview, then back -> rules keeps everything
    await cta.click();
    await page.waitForURL(/gifts\/create\/preview/, { timeout: 60000 });
    check('Forward: Continue goes to the Preview step', true);
    await page.goBack();
    await page.waitForURL(/gifts\/create\/rules/, { timeout: 60000 });
    await page.waitForTimeout(2000);
    const toggle2 = page.locator('button[aria-controls="rules-additional-settings"]');
    check('Backward: Rules step still shows the 3 conditions in its summary', t.three.test((await toggle2.innerText()).replace(/\s+/g, ' ')), (await toggle2.innerText()).replace(/\s+/g, ' '));
    await cta.click();
    await page.waitForURL(/gifts\/create\/preview/, { timeout: 60000 });
    await page.waitForTimeout(1500);

    // save through the real Preview CTA
    const names = await page.locator('button:visible').allInnerTexts();
    const saveBtn = page.locator('button:visible').filter({ hasText: /save|opslaan|update|bijwerken|publish|publiceer/i }).first();
    await saveBtn.click();
    await page.waitForTimeout(4000);
    const { data: saved } = await db.from('gifts').select('offer_conditions_nl, offer_conditions_en').eq('id', ids[kind]).single();
    const stored = saved.offer_conditions_nl ?? '';
    const lines = stored.split('\n').map((l) => l.trim()).filter(Boolean);
    const expected = [kind === 'value' ? 'Legacy single condition' : 'Not valid on public holidays', 'Reservation 24h in advance', 'Only on weekdays'];
    check('Saved: the 3 real conditions are stored, one per line, no empty row', expected.every((c) => lines.includes(c)) && !/\n\s*\n\s*\n/.test(stored), JSON.stringify(stored).slice(0, 160));
    if (!expected.every((c) => lines.includes(c))) console.log('  INFO preview buttons:', names.join(' | '));
    await ctx.close();

    // public Gift page: separate bullets
    await db.from('gifts').update({ status: 'published' }).eq('id', ids[kind]);
    const pub = await (await browser.newContext({ viewport: vp })).newPage();
    await pub.goto(`${BASE}/gift/${ids[kind]}`, { waitUntil: 'load', timeout: 180000 });
    await pub.waitForTimeout(5000);
    await pub.locator('button[aria-expanded]').filter({ hasText: /Terms|Voorwaarden/i }).first().click().catch(() => {});
    await pub.waitForTimeout(600);
    const bullets = await pub.locator('ul.list-disc li').allInnerTexts();
    check('Public Gift page renders the conditions as separate bullets', expected.every((c) => bullets.includes(c)), JSON.stringify(bullets).slice(0, 160));
    check('...and no blank bullet', bullets.every((b) => b.trim().length > 0));

    // reopen/edit round trip
    const ctx2 = await browser.newContext({ viewport: vp, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
    const p2 = await login(ctx2, locale);
    await toRules(p2, ids[kind]);
    const t2 = p2.locator('button[aria-controls="rules-additional-settings"]');
    check('Reopen/edit: conditions round-trip back into rows (summary 3 conditions)', t.three.test((await t2.innerText()).replace(/\s+/g, ' ')), (await t2.innerText()).replace(/\s+/g, ' '));
    await t2.click();
    const back = await p2.locator(`input[aria-label^="${t.cond}"]`).evaluateAll((els) => els.map((e) => e.value));
    check('...with the exact same texts', JSON.stringify(back) === JSON.stringify(expected), JSON.stringify(back));
    await ctx2.close();
  }
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
} finally {
  await browser.close();
  const steps = [
    () => db.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId), () => db.from('gifts').delete().eq('location_id', locationId),
    () => db.from('business_capabilities').delete().eq('partner_id', partnerId), () => db.from('lg_subscriptions').delete().eq('partner_id', partnerId),
    () => db.from('lg_notification_preferences').delete().eq('partner_id', partnerId), () => db.from('locations').delete().eq('partner_id', partnerId),
    () => db.from('partners').delete().eq('id', partnerId), () => db.from('profile_roles').delete().eq('profile_id', profileId),
    () => db.from('profiles').delete().eq('id', profileId), () => db.auth.admin.deleteUser(profileId),
  ];
  for (const s of steps) { try { const x = await s(); if (x && x.error) console.log('cleanup warning:', x.error.message); } catch (e) { console.log('cleanup warning:', e.message); } }
  console.log(`\n${pass} passed, ${fail} failed`);
}
