// Admin cleanup (client review 2023-10-26) - the Action Center (one unified work queue).
// Needs admin on :3002 and backend on :3001. Read-only apart from one temporary admin account.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const email = `actioncenter+${Date.now().toString(36)}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();
  const get = async (path) => (await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })).json();

  const unauth = await fetch(`${API}/api/admin/actions`);
  ok(unauth.status === 401 || unauth.status === 403, `queue requires an admin (${unauth.status} without a token)`);

  const q = await get('/api/admin/actions');
  const dash = (await get('/api/admin/dashboard')).needs_attention;
  const by = (type) => q.tasks.filter((t) => t.type === type).length;
  console.log('   queue counts', JSON.stringify(q.counts));
  ok(new Set(q.tasks.map((t) => t.id)).size === q.tasks.length, `no duplicate tasks (${q.tasks.length} tasks, one per record)`);
  ok(by('business_review') === dash.onboarding_in_review, `business reviews: queue ${by('business_review')} = dashboard ${dash.onboarding_in_review}`);
  ok(by('go_live') === dash.onboarding_awaiting_activation, `Go Live: queue ${by('go_live')} = dashboard ${dash.onboarding_awaiting_activation}`);
  ok(by('gift_review') === dash.gift_reviews, `Gift reviews: queue ${by('gift_review')} = dashboard ${dash.gift_reviews}`);
  ok(by('profile_change') === dash.profile_changes, `profile changes: queue ${by('profile_change')} = dashboard ${dash.profile_changes}`);
  ok(by('gift_change') === dash.gift_changes, `Gift changes: queue ${by('gift_change')} = dashboard ${dash.gift_changes}`);
  ok(by('payout') === dash.lg_payouts_pending, `payouts: queue ${by('payout')} = dashboard ${dash.lg_payouts_pending}`);
  ok(by('payout_details') === dash.payout_details_pending_review, `bank details: queue ${by('payout_details')} = dashboard ${dash.payout_details_pending_review}`);
  ok(by('delivery_failed') === dash.lg_delivery_failed, `failed deliveries: queue ${by('delivery_failed')} = dashboard ${dash.lg_delivery_failed}`);
  const firstNormal = q.tasks.findIndex((t) => t.priority === 'normal');
  ok(firstNormal === -1 || q.tasks.slice(firstNormal).every((t) => t.priority === 'normal'), 'urgent tasks come first');
  ok(q.tasks.every((t) => t.title && t.subtitle && t.reason && t.href), 'every task has title, record, reason and a link');
  ok(q.counts.total === q.tasks.length && q.counts.reviews + q.counts.activations + q.counts.payouts + q.counts.issues === q.counts.total, 'category counts add up to the total');

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  // Dashboard banner + sidebar badge
  await page.goto(`${ADMIN}/lg-admin`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=action-center-banner]').waitFor();
  const bannerText = await page.locator('[data-testid=action-center-banner]').innerText();
  ok(bannerText.includes(String(q.counts.total)), `dashboard banner shows ${q.counts.total} actions`);
  await page.locator('[data-testid=actions-badge]').waitFor();
  ok((await page.locator('[data-testid=actions-badge]').innerText()) === String(q.counts.total), 'sidebar "Action Center" badge shows the same number');

  // Page
  await page.locator('[data-testid=action-center-banner]').click();
  await page.waitForURL(/\/lg-admin\/actions/);
  await page.locator('[data-testid=action-row]').first().waitFor();
  ok((await page.locator('[data-testid=action-row]').count()) === q.counts.total, `Action Center lists all ${q.counts.total} tasks`);
  await page.screenshot({ path: process.env.SHOTS + '/admin-action-center.png' });

  // Filters (URL-driven)
  await page.locator('[data-testid=action-filter-payouts]').click();
  await page.waitForURL(/filter=payouts/);
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=action-row]').length === n, q.counts.payouts);
  ok(page.url().includes('filter=payouts') && (await page.locator('[data-testid=action-row]').count()) === q.counts.payouts, `Payouts filter -> ${q.counts.payouts} rows, in the URL`);
  await page.locator('[data-testid=action-filter-urgent]').click();
  await page.waitForURL(/filter=urgent/);
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=action-row]').length === n, q.counts.urgent);
  ok((await page.locator('[data-testid=action-row]').count()) === q.counts.urgent, `Urgent filter -> ${q.counts.urgent} rows`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=action-row]').first().waitFor();
  ok((await page.locator('[data-testid=action-row]').count()) === q.counts.urgent, 'filter survives a refresh');

  // Handle -> the EXACT record, for every kind of task
  const seen = new Set();
  for (const task of q.tasks) {
    if (seen.has(task.type)) continue;
    seen.add(task.type);
    await page.goto(`${ADMIN}/lg-admin/actions`, { waitUntil: 'domcontentloaded' });
    const link = page.locator(`a[href="/lg-admin${task.href}"]`).first();
    await link.waitFor();
    await link.click();
    let opened = false;
    try {
      if (task.type === 'business_review' || task.type === 'go_live') {
        await page.waitForURL(new RegExp(`/lg-admin/onboarding/${task.id.split(':')[1]}`));
        opened = true;
      } else if (task.type === 'profile_change' || task.type === 'gift_change') {
        await page.waitForURL(new RegExp(`/${task.id.split(':')[1]}$`));
        opened = true;
      } else if (task.type === 'gift_review') {
        await page.locator('[role=dialog]:has-text("Gift Review")').waitFor();
        opened = (await page.locator('[role=dialog]').first().innerText()).includes(task.subtitle.split(' · ')[0]);
      } else if (task.type === 'payout' || task.type === 'payout_details') {
        const name = task.subtitle.split(' · ')[0];
        await page.locator(`[role=dialog]:has-text("${name}")`).first().waitFor({ timeout: 60000 });
        opened = true;
      } else if (task.type === 'delivery_failed') {
        const pub = task.subtitle.split(' · ').pop();
        await page.locator(`[role=dialog]:has-text("${pub}")`).first().waitFor({ timeout: 60000 });
        opened = true;
      }
    } catch (e) { opened = false; }
    ok(opened, `Handle (${task.type}) opens the exact record: ${task.subtitle.slice(0, 60)}`);
  }

  // Empty + error states (mocked)
  await page.route('**/api/admin/actions', (route) => route.fulfill({ json: { tasks: [], counts: { total: 0, urgent: 0, reviews: 0, activations: 0, payouts: 0, issues: 0 } } }));
  await page.goto(`${ADMIN}/lg-admin/actions`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=action-empty]').waitFor();
  ok((await page.locator('[data-testid=action-empty]').innerText()).includes('no actions requiring immediate attention'), 'empty queue shows the "no actions" message');
  await page.unroute('**/api/admin/actions');
  await page.route('**/api/admin/actions', (route) => route.fulfill({ status: 500, json: { error: 'boom' } }));
  await page.goto(`${ADMIN}/lg-admin/actions`, { waitUntil: 'domcontentloaded' });
  await page.locator('text=could not be loaded').waitFor({ timeout: 60000 });
  ok(await page.locator('button:has-text("Try again")').count() === 1, 'a failed load shows an error with Try again (not an empty queue)');

  // Phone
  await page.unroute('**/api/admin/actions');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ADMIN}/lg-admin/actions`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=action-row]').first().waitFor();
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no horizontal scroll');
  await page.screenshot({ path: process.env.SHOTS + '/admin-action-center-phone.png' });
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
