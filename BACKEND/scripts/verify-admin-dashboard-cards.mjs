// Admin cleanup (client review 2023-10-26) - every LocalGifts dashboard card opens the filtered list.
// Needs admin on :3002 and backend on :3001. Creates and deletes one temporary admin account.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const email = `cardcheck+${Date.now().toString(36)}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();
  const get = async (path) => (await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const stats = await get('/api/admin/dashboard');
  const na = stats.needs_attention;
  console.log('counts', JSON.stringify({ ...na, lg: stats.lg }));
  ok(typeof na.onboarding_in_review === 'number' && typeof na.onboarding_awaiting_activation === 'number', 'dashboard API exposes the split onboarding counts');
  ok(na.onboarding_in_review + na.onboarding_awaiting_activation === na.onboarding_reviews, 'split counts add up to the combined count');

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  async function clickCard(label, urlPart) {
    await page.goto(`${ADMIN}/lg-admin`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    const card = page.locator(`a[href="${urlPart}"]`).first();
    await card.waitFor();
    await card.click();
    await page.waitForURL((u) => (u.pathname + u.search) === urlPart, { timeout: 60000 }).catch(() => {});
    ok((new URL(page.url()).pathname + new URL(page.url()).search) === urlPart, `${label}: card opens ${urlPart}`);
  }

  // Business applications / Go Live -> onboarding queue with matching total
  for (const [label, st, count] of [['Business applications', 'in_review', na.onboarding_in_review], ['Awaiting Go Live', 'paid_awaiting_activation', na.onboarding_awaiting_activation]]) {
    await clickCard(label, `/lg-admin/onboarding?status=${st}`);
    const header = page.locator('text=/\\d+ applications? total/');
    await header.waitFor();
    await page.waitForTimeout(1200);
    const total = parseInt((await header.first().innerText()).match(/\d+/)[0], 10);
    ok(total === count, `${label}: list shows ${total}, card says ${count}`);
  }

  // Gift reviews -> pending list
  await clickCard('Gift reviews', '/lg-admin/gifts?tab=gift-reviews&status=pending');
  await page.waitForTimeout(1500);
  const pendingTab = await page.locator('button[role=tab][data-state=active]').innerText();
  ok(/gift review/i.test(pendingTab), `Gift reviews tab active (${pendingTab.trim()})`);
  const rowsGR = await page.locator('table tbody tr, [data-testid=gift-review-row]').count();
  console.log('   gift review rows', rowsGR, 'card', na.gift_reviews);

  // Payouts
  await clickCard('Payouts', '/lg-admin/payouts?filter=pending');
  await page.locator('button[aria-pressed=true]:has-text("Showing")').waitFor();
  await page.waitForTimeout(2500);
  await page.locator('[data-testid=payout-requested-badge]').first().waitFor({ timeout: 60000 }).catch(() => {});
  const payoutRows = await page.locator('[data-testid=payout-requested-badge]').count();
  await page.screenshot({ path: process.env.SHOTS + '/admin-payouts.png' });
  ok(na.lg_payouts_pending === 0 ? payoutRows === 0 : payoutRows >= 1, `Payouts: ${payoutRows} business(es) listed for ${na.lg_payouts_pending} pending payout(s)`);
  ok(await page.locator('button[aria-pressed=true]:has-text("Showing")').count() === 1, 'Payouts: filter chip shows as active');

  // Deliveries failed
  await clickCard('Failed deliveries', '/lg-admin/gifts?tab=deliveries&view=failed');
  await page.waitForTimeout(1500);
  ok(await page.locator('[data-testid=tab-deliveries][data-state=active]').count() === 1, 'Deliveries tab active');

  // Businesses LIVE
  await clickCard('Businesses LIVE', '/lg-admin/locations?status=live');
  await page.waitForTimeout(2500);
  const live = await get('/api/admin/give/businesses?onboarding_status=live&limit=100');
  ok(live.total === stats.lg.businesses_live, `Businesses LIVE: list total ${live.total}, card says ${stats.lg.businesses_live}`);
  const rows = await page.locator('a[href*="/lg-admin/locations/"]').count();
  ok(rows === Math.min(20, live.total), `Businesses LIVE: ${rows} row(s) on screen`);

  // Gifts published
  await clickCard('Gifts Published', '/lg-admin/gifts?tab=templates&status=published');
  await page.waitForTimeout(2000);
  const tplRows = await page.locator('table tbody tr').count();
  ok(tplRows === Math.min(50, stats.lg.gifts_published), `Gifts Published: ${tplRows} row(s), card says ${stats.lg.gifts_published}`);

  // Tab switch clears the filter
  await page.locator('[role=tab]', { hasText: /Instances/ }).click();
  await page.waitForTimeout(2000);
  ok(!page.url().includes('status=published'), 'switching tab clears the status filter');
  await page.screenshot({ path: process.env.SHOTS + '/admin-dashboard.png' });
  await page.goto(`${ADMIN}/lg-admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('a[href="/lg-admin/payouts?filter=pending"]').waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: process.env.SHOTS + '/admin-dashboard.png' });
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
