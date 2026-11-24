// Simplified gift mapping (27 Oct 2026) - the Admin screens in a real browser: the "Gift options" page (22 options) and the Gift
// classification panel. Needs the admin app on :3002 and the backend on :3001. Uses a temporary admin and a temporary Gift (removed after).
import { chromium } from 'playwright';
import { createRequire } from 'node:module';

process.chdir('../BACKEND');
await import('../../BACKEND/node_modules/dotenv/config.js');
const { default: sb } = await import('../../BACKEND/config/supabaseAdmin.js');
const bcrypt = createRequire(new URL('../../BACKEND/package.json', import.meta.url))('bcrypt');

const ADMIN = 'http://localhost:3002';
const API = 'http://localhost:3001';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${c ? '' : ' - ' + x}`); };
const stamp = Date.now();
const email = `ui-classify-${stamp}@example.com`;
const pw = 'TestAdminPass123!';
let giftId = null; const tempOptions = [];

await sb.from('admin_users').insert({ email, password_hash: await bcrypt.hash(pw, 10) });
const login = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) })).json();
const { data: loc } = await sb.from('locations').select('id').eq('active', true).limit(1).single();
const { data: gift } = await sb.from('gifts').insert({ location_id: loc.id, type: 'offer', title_nl: `UI test ${stamp}`, title_en: `UI test ${stamp}`, category: 'eat_drink', price_cents: 1500, status: 'draft', validity_days: 30, offer_conditions_nl: 'x', offer_conditions_en: 'x' }).select('id').single();
giftId = gift.id;

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, login.token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // ---------- Gift options page
  await page.goto(`${ADMIN}/lg-admin/gift-options`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('options-list').waitFor();
  ok((await page.getByTestId('options-tab-category').innerText()).includes('(4)'), 'Gift options: Categories tab shows 4');
  ok((await page.getByTestId('options-tab-moment').innerText()).includes('(9)'), 'Gift options: Moments tab shows 9');
  ok((await page.getByTestId('options-tab-interest').innerText()).includes('(8)'), 'Gift options: Interests tab shows the assignable interests');
  await page.getByTestId('options-tab-moment').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=option-row]').length === 9);
  ok(/Birthday/.test(await page.getByTestId('options-list').innerText()), 'Moments list shows the nine moments');
  await page.getByTestId('add-option').click();
  await page.locator('#opt-en').fill(`UI moment ${stamp}`);
  await page.locator('#opt-nl').fill(`UI moment NL ${stamp}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.waitForFunction((s) => document.body.innerText.includes(`UI moment ${s}`), stamp);
  ok(true, 'a moment can be added from the page');
  const { data: created } = await sb.from('give3_moments').select('id').eq('label_en', `UI moment ${stamp}`).maybeSingle();
  if (created) tempOptions.push(created.id);
  ok(!!created, 'the new moment is stored');
  await page.getByTestId('options-tab-interest').click();
  await page.getByTestId('add-option').click();
  ok(await page.getByRole('dialog').getByRole('button', { name: 'Save' }).isDisabled(), 'an interest cannot be saved without a name');
  await page.keyboard.press('Escape');

  // ---------- Gift classification panel
  await page.goto(`${ADMIN}/lg-admin/give/gifts/${giftId}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('gift-classification').waitFor();
  const panel = page.getByTestId('gift-classification');
  ok(/Choose at least one to approve/.test(await panel.innerText()), 'panel: an unclassified Gift shows "Choose at least one to approve"');
  ok(await page.getByTestId('save-classification').isDisabled(), 'panel: Save is disabled until something changes');
  await panel.getByRole('button', { name: /Eat & Drink/ }).click();
  await panel.getByRole('button', { name: /Experiences/ }).click();
  ok(/Ready to approve/.test(await panel.innerText()), 'panel: with a category it is ready to approve');
  ok((await panel.innerText()).includes('Something Delicious'), 'panel: interests of the chosen categories are offered');
  ok(!(await panel.innerText()).includes('Something Tangible'), 'panel: interests of other categories are not');
  await panel.getByRole('button', { name: /Birthday/ }).click();
  await panel.getByRole('button', { name: /Thank You/i }).click();
  await panel.getByRole('button', { name: /Something Delicious/ }).click();
  const putDone = page.waitForResponse((r) => r.url().includes('/gift-classification/') && r.request().method() === 'PUT');
  await page.getByTestId('save-classification').click();
  ok((await putDone).status() === 200, 'panel: the save request succeeds');
  const saved = await (await fetch(`${API}/api/admin/gift-classification/${giftId}`, { headers: { Authorization: `Bearer ${login.token}` } })).json();
  ok(saved.category_ids.length === 2 && saved.moment_ids.length === 2 && saved.interest_ids.length === 1, 'panel: the classification was saved (2 categories, 2 moments, 1 interest)', JSON.stringify(saved));
  // removing a category removes the interests that only belonged to it
  await panel.getByRole('button', { name: /Eat & Drink/ }).click();
  ok(!(await panel.innerText()).includes('Something Delicious'), 'panel: removing a category drops its interests from view');
  await page.screenshot({ path: `${process.env.SHOTS ?? '.'}/classification-panel.png`, fullPage: true });
  ok(errors.length === 0, 'no uncaught page errors', errors.join(' | '));
} catch (e) {
  fail++; console.error('ERROR', e.message);
} finally {
  await browser.close();
  for (const t of ['gift_give_category', 'gift_give_moments', 'gift_give_interests']) await sb.from(t).delete().eq('gift_id', giftId);
  await sb.from('gifts').delete().eq('id', giftId);
  for (const id of tempOptions) await sb.from('give3_moments').delete().eq('id', id);
  await sb.from('admin_users').delete().eq('email', email);
  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
