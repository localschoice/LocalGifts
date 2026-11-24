// Admin Gift page: "Save changes" lives in the header and only shows while something is unsaved.
// Needs admin on :3002 and backend on :3001. The save request is intercepted (nothing is written).
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const email = `savebar+${Date.now().toString(36)}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();
  const gifts = await (await fetch(`${API}/api/admin/lg/gifts?status=published&limit=100`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const gift = gifts.gifts.find((g) => g.type === 'value') ?? gifts.gifts[0];

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  const saves = [];
  await page.route('**/api/admin/give/**', async (route) => {
    const req = route.request();
    if (req.method() === 'PUT' || req.method() === 'PATCH') {
      saves.push(req.postDataJSON());
      return route.fulfill({ json: { ok: true } });
    }
    return route.continue();
  });

  const availSaves = [];
  await page.route('**/api/admin/availability/gift/**', async (route) => {
    const req = route.request();
    if (req.method() === 'PUT') { availSaves.push(req.postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    return route.continue();
  });
  await page.goto(`${ADMIN}/lg-admin/give/gifts/${gift.id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('h1').first().waitFor();
  await page.locator('input[type=number]').first().waitFor();
  await page.waitForTimeout(1000);
  const saveBtn = page.locator('[data-testid=save-changes]');
  ok(await saveBtn.count() === 1 && await saveBtn.isDisabled(), 'no changes -> Save button is in the header but disabled');
  ok(await page.locator('button:has-text("Save Together settings")').count() === 0, 'old in-page Together save button is gone');

  const price = page.locator('input[type=number]').first();
  const original = await price.inputValue();
  await price.fill(String(Number(original) + 1));
  await page.waitForFunction(() => !document.querySelector('[data-testid=save-changes]')?.disabled);
  const inHeader = await saveBtn.evaluate((el) => !!el.closest('div.border-b'));
  ok(inHeader && await saveBtn.isEnabled(), 'editing a field -> "Save changes" in the header becomes enabled');
  ok(await page.locator('[data-testid=discard-changes]').count() === 1, 'a Discard button appears with it');
  await page.screenshot({ path: process.env.SHOTS + '/admin-savebar-dirty.png' });

  await price.fill(original);
  await page.waitForTimeout(300);
  ok(await saveBtn.isDisabled(), 'putting the value back -> button disabled again');

  await price.fill(String(Number(original) + 1));
  await page.locator('[data-testid=discard-changes]').waitFor();
  await page.locator('[data-testid=discard-changes]').click();
  await page.waitForTimeout(300);
  ok(await saveBtn.isDisabled() && (await price.inputValue()) === original, 'Discard resets the form and disables the button');

  // Together change alone also shows it; payload carries only the changed group
  const current = await page.locator('[data-testid^=together-][class*="border-gold"]').first().getAttribute('data-testid').catch(() => null);
  const target = current === 'together-no' ? 'together-unknown' : 'together-no';
  await page.locator(`[data-testid=${target}]`).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=save-changes]')?.disabled);
  await saveBtn.click();
  await page.waitForTimeout(800);
  ok(saves.length === 1 && 'together_eligible' in saves[0] && !('price_cents' in saves[0]), `Together-only change saves only Together fields (${Object.keys(saves[0] ?? {}).join(',')})`);

  // Availability: switching the option enables the header button too
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=availability-panel]').waitFor();
  await page.waitForTimeout(800);
  ok(await saveBtn.isDisabled(), 'availability untouched -> header button disabled');
  await page.locator('label:has-text("Not redeemable")').click();
  await page.locator('[data-testid=discard-changes]').click();
  await page.waitForTimeout(300);
  ok(await saveBtn.isDisabled() && await page.locator('input[type=radio]').first().isChecked(), 'Discard also resets the availability choice');

  await page.locator('label:has-text("Stopped for sale")').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=save-changes]')?.disabled);
  ok(true, 'switching availability -> header "Save changes" becomes enabled');
  await saveBtn.click();
  await page.waitForTimeout(500);
  ok(availSaves.length === 0, 'no reason yet -> nothing is sent');
  ok(await page.locator('[data-testid=availability-reason]').evaluate((el) => el === document.activeElement), 'the missing reason field is focused');
  ok(await page.locator('text=Add a reason for this availability change.').count() === 1, 'a clear message says what is missing');
  await page.locator('[data-testid=availability-reason]').fill('Out of stock this week');
  await saveBtn.click();
  await page.waitForTimeout(800);
  ok(availSaves.length === 1 && availSaves[0].state === 'stopped_for_sale' && availSaves[0].reason === 'Out of stock this week', `header Save sends the availability change (${JSON.stringify(availSaves[0] ?? {})})`);
  // Back with unsaved changes asks first (reload: the mocked availability save above leaves the panel in a stub state)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('input[type=number]').first().waitFor();
  await page.waitForTimeout(800);
  await page.locator('input[type=number]').first().fill(String(Number(original) + 2));
  let dialogMsg = null;
  page.once('dialog', (d) => { dialogMsg = d.message(); d.dismiss(); });
  await page.locator('button:has-text("Back")').click();
  await page.waitForTimeout(500);
  ok(/unsaved/i.test(dialogMsg ?? '') && page.url().includes('/give/gifts/'), 'Back with unsaved changes asks before leaving (and stays on cancel)');

  // phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: process.env.SHOTS + '/admin-savebar-phone.png' });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no horizontal scroll');
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
