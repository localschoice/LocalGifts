// Review #19 - consumer onboarding. NEW account verifies its email -> onboarding (resumable, DB-backed).
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 170) : ''}`); };
const stamp = Date.now();
const users = [];
const browser = await chromium.launch();

async function newUnverifiedUser(tag) {
  const email = `smoke.onb.${tag}.${stamp}@example.com`;
  const { data, error } = await db.auth.admin.generateLink({ type: 'signup', email, password: 'Onboard!234' });
  if (error) throw error;
  users.push(data.user.id);
  await db.from('profiles').upsert({ id: data.user.id, name: 'Onboard ' + tag, email, locale: 'nl' });
  return { email, id: data.user.id, hash: data.properties.hashed_token };
}
const row = async (id) => (await db.from('lg_customer_preferences').select('*').eq('customer_id', id).maybeSingle()).data;

try {
  // an EXISTING customer with preferences (never started onboarding) must never be gated
  const legacyEmail = `smoke.onb.legacy.${stamp}@example.com`;
  const legacy = await db.auth.admin.createUser({ email: legacyEmail, password: 'Onboard!234', email_confirm: true });
  users.push(legacy.data.user.id);
  await db.from('profiles').upsert({ id: legacy.data.user.id, name: 'Legacy', email: legacyEmail, locale: 'nl' });
  await db.from('lg_customer_preferences').insert({ customer_id: legacy.data.user.id, category_slugs: ['shops'] });

  const A = await newUnverifiedUser('a');
  check('Before verifying, nothing exists in onboarding', (await row(A.id)) === null);

  console.log('\n=== NEW account: verify email -> onboarding ===');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/auth/verified?token_hash=${A.hash}&type=signup`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/\/onboarding/, { timeout: 90000 });
  await p.getByRole('heading', { name: /Maak LocalGifts van jou/ }).waitFor({ timeout: 60000 });
  check('Verifying the email lands on onboarding step 1 (Welcome)', true, p.url());
  let r = await row(A.id);
  check('The status is stored in the database: pending, step 1', r?.onboarding_status === 'pending' && r?.onboarding_step === 1, JSON.stringify({ s: r?.onboarding_status, st: r?.onboarding_step }));
  check('Welcome shows the CTA, the note and a Skip option', (await p.getByRole('button', { name: /Maak het persoonlijk/ }).count()) === 1 && /minder dan een minuut/.test(await p.locator('body').innerText()) && (await p.getByRole('button', { name: /Nu overslaan/ }).count()) === 1);
  const bg = await p.locator('img[src*="welcome-mobile"]').evaluate((e) => e.complete && e.naturalWidth > 0);
  check('The welcome photo is shown', bg);

  await p.getByRole('button', { name: /Maak het persoonlijk/ }).click();
  await p.getByRole('heading', { name: /Wat krijg jij écht graag cadeau/ }).waitFor({ timeout: 30000 });
  check('Step 2 shows the app\'s real categories as groups (from the backend)', (await p.getByRole('checkbox').count()) >= 3, await p.getByRole('checkbox').count());
  const names = await p.getByRole('checkbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const apiCats = (await (await fetch(`${API}/api/categories`)).json()).filter((c) => c.is_active).map((c) => c.name_nl || c.name);
  check('The groups match the categories endpoint', names.every((n) => apiCats.includes(n)), names.join('|'));
  check('Each group shows its own image from the endpoint', (await p.locator('li img').count()) >= 1);

  // select a group, open it, pick a chip
  await p.getByRole('checkbox', { name: names[0] }).click();
  await p.locator('li', { has: p.getByRole('checkbox', { name: names[0] }) }).getByRole('button', { name: /Expand/ }).click({ force: true });
  const chip = p.locator('li', { has: p.getByRole('checkbox', { name: names[0] }) }).locator('button[aria-pressed]').first();
  const chipText = (await chip.innerText()).trim();
  await chip.click();
  await p.waitForTimeout(1800);
  r = await row(A.id);
  check('Selections are saved to the database as they are made', (r?.category_slugs ?? []).length === 1 && (r?.receive_subcategory_ids ?? []).length === 1, JSON.stringify({ c: r?.category_slugs, s: r?.receive_subcategory_ids }));

  await p.getByRole('button', { name: /Dit past bij mij/ }).click();
  await p.getByRole('heading', { name: /Wat geef jij graag cadeau/ }).waitFor({ timeout: 30000 });
  await p.waitForTimeout(1500);
  r = await row(A.id);
  check('Moving on stores the step (3) in the database', r?.onboarding_step === 3, r?.onboarding_step);
  check('Step 3: "Hetzelfde als voor mij" is ON by default', (await p.getByRole('switch').getAttribute('aria-checked')) === 'true' && /Alle keuzes zijn overgenomen/.test(await p.locator('body').innerText()));

  // language toggle on every step: switch to English, the whole screen follows, then back
  await p.getByRole('button', { name: 'EN', exact: true }).click();
  await p.getByRole('heading', { name: /What do you like to give[?]/ }).waitFor({ timeout: 30000 });
  const enText = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  check('The NL/EN toggle switches the whole step to English', /Same as for me/.test(enText) && /We just copied your choices/.test(enText) && /Done/.test(enText));
  await p.waitForTimeout(800);
  check('...and saves it on the account', (await db.from('profiles').select('locale').eq('id', A.id).single()).data.locale === 'en');
  const enNames = await p.getByRole('checkbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  check('Category names switch language too', enNames.some((n) => /Shops|Eat & Drink|Experiences|Services/.test(n)), enNames.join('|'));
  await p.getByRole('button', { name: 'NL', exact: true }).click();
  await p.getByRole('heading', { name: /Wat geef jij graag cadeau/ }).waitFor({ timeout: 30000 });

  console.log('\n=== Resumable ===');
  await p.reload({ waitUntil: 'load' });
  await p.getByRole('heading', { name: /Wat geef jij graag cadeau/ }).waitFor({ timeout: 60000 });
  check('Refreshing resumes at step 3', true);
  await p.goto(`${BASE}/home`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/\/onboarding/, { timeout: 60000 });
  check('Opening Home while pending sends the customer back to onboarding', /\/onboarding/.test(p.url()), p.url());
  await p.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/\/onboarding/, { timeout: 60000 });
  check('...also from Discover (until they finish or skip)', /\/onboarding/.test(p.url()));

  // a different browser / device signs in -> the same step
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx2.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); } catch {} });
  const p2 = await ctx2.newPage();
  await p2.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 }); await p2.waitForTimeout(2500);
  await p2.locator('#email').fill(A.email); await p2.locator('#password').fill('Onboard!234');
  await p2.getByRole('button', { name: /sign in|inloggen/i }).click();
  await p2.waitForURL(/\/onboarding|\/home|\/discover/, { timeout: 120000 });
  await p2.waitForURL(/\/onboarding/, { timeout: 60000 });
  await p2.getByRole('heading', { name: /Wat geef jij graag cadeau/ }).waitFor({ timeout: 60000 });
  check('Another device/browser resumes at the same step (state is in the database)', true);
  await ctx2.close();

  // adjust give -> switch turns off; then Done
  const dChecks = p.getByRole('checkbox');
  await dChecks.nth(1).click(); // change give (a different group)
  await p.waitForTimeout(700);
  check('Editing a group turns "Same as for me" off', (await p.getByRole('switch').getAttribute('aria-checked')) === 'false');
  await p.waitForTimeout(1500);
  r = await row(A.id);
  check('The independent give choice is stored separately', r?.give_same_as_receive === false && (r?.give_category_slugs ?? []).length === 2, JSON.stringify({ same: r?.give_same_as_receive, g: r?.give_category_slugs }));
  await p.getByRole('button', { name: /^Klaar/ }).click();
  await p.waitForURL(/\/home/, { timeout: 60000 });
  r = await row(A.id);
  check('Done lands on Home and the status is completed in the database', r?.onboarding_status === 'completed' && !!r?.onboarding_completed_at, r?.onboarding_status);
  await p.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(4000);
  check('After finishing, the app is no longer gated', /\/discover/.test(p.url()));
  await p.goto(`${BASE}/onboarding`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForURL(/\/home/, { timeout: 60000 });
  check('/onboarding bounces a finished customer to Home', true);

  // verifying again with the same account must never reopen onboarding
  const reuse = await row(A.id);
  const startAgain = await (await fetch(`${API}/api/lg/me/onboarding/start`, { method: 'POST', headers: { Authorization: `Bearer ${(await ctx.storageState()).origins[0]?.localStorage?.find((x) => /auth-token/.test(x.name))?.value ? JSON.parse((await ctx.storageState()).origins[0].localStorage.find((x) => /auth-token/.test(x.name)).value).access_token : ''}` } })).json();
  check('Starting again never reopens a completed onboarding', startAgain.status === 'completed' && reuse.onboarding_status === 'completed', startAgain.status);

  console.log('\n=== Profile -> Voorkeuren ===');
  await p.goto(`${BASE}/profile/preferences`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(5000);
  const pt = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  check('Voorkeuren has "Wat ik graag krijg" and "Wat ik graag geef" sections', /Wat ik graag krijg/.test(pt) && /Wat ik graag geef/.test(pt));
  check('...with the same-as-receiving switch off (they chose differently)', (await p.getByRole('switch', { name: /Hetzelfde als voor mij/ }).getAttribute('aria-checked')) === 'false');
  await p.screenshot({ path: `${process.env.TEMP}/bug19-pref.png`, fullPage: true });
  await ctx.close();

  console.log('\n=== Skip ===');
  const B = await newUnverifiedUser('b');
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx3.addInitScript(() => { try { localStorage.setItem('lg_locale', 'nl'); } catch {} });
  const p3 = await ctx3.newPage();
  await p3.goto(`${BASE}/auth/verified?token_hash=${B.hash}&type=signup`, { waitUntil: 'load', timeout: 150000 });
  await p3.waitForURL(/\/onboarding/, { timeout: 90000 });
  await p3.getByRole('button', { name: /Nu overslaan/ }).click();
  await p3.waitForURL(/\/home/, { timeout: 60000 });
  const rb = await row(B.id);
  check('Skip lands on Home and is stored as skipped', rb?.onboarding_status === 'skipped', rb?.onboarding_status);
  await p3.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 150000 }); await p3.waitForTimeout(3500);
  check('A skipped customer is never sent back', /\/discover/.test(p3.url()));
  await ctx3.close();

  console.log('\n=== Existing customers are not forced in ===');
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p4 = await ctx4.newPage();
  await p4.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 }); await p4.waitForTimeout(2500);
  await p4.locator('#email').fill(legacyEmail); await p4.locator('#password').fill('Onboard!234');
  await p4.getByRole('button', { name: /sign in|inloggen/i }).click();
  await p4.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
  await p4.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 150000 }); await p4.waitForTimeout(4000);
  check('An existing customer (never started) is not gated', /\/discover/.test(p4.url()) && (await row(legacy.data.user.id))?.onboarding_status == null);
  await ctx4.close();
} finally {
  for (const id of users) { await db.from('lg_customer_preferences').delete().eq('customer_id', id); await db.from('profiles').delete().eq('id', id); await db.auth.admin.deleteUser(id); }
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
