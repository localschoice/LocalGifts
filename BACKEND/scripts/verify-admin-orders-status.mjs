// Admin cleanup (client review 2023-10-26) - Orders show payment and redemption as two separate statuses.
// Needs admin on :3002 and backend on :3001. Creates and deletes one temporary admin account.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { derivePaymentStatus, deriveRedemptionStatus } from '../services/lg.orderStatus.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const email = `orderscheck+${Date.now().toString(36)}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

// Pure derivation
ok(derivePaymentStatus({ status: 'partially_redeemed', price_paid_cents: 5000, refunded_amount_cents: 0 }, { status: 'paid' }) === 'paid', 'partially redeemed order is still Paid');
ok(deriveRedemptionStatus({ status: 'partially_redeemed' }) === 'partially_redeemed', 'partially redeemed -> partially_redeemed');
ok(derivePaymentStatus({ status: 'refunded', price_paid_cents: 5000, refunded_amount_cents: 5000 }, { status: 'paid' }) === 'refunded', 'fully refunded -> refunded');
ok(derivePaymentStatus({ status: 'delivered', price_paid_cents: 5000, refunded_amount_cents: 1000 }, { status: 'paid' }) === 'partially_refunded', 'part refund -> partially_refunded');
ok(deriveRedemptionStatus({ status: 'refunded' }) === 'not_redeemed', 'refunded order is not "redeemed"');
ok(deriveRedemptionStatus({ status: 'delivery_failed' }) === 'not_redeemed', 'delivery failure is not a redemption state');

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();
  const get = async (path) => (await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })).json();

  const all = await get('/api/admin/lg/instances?limit=50');
  ok(all.instances.every((i) => i.payment_status && i.redemption_status), `every order carries both statuses (${all.total} orders)`);
  const pays = await Promise.all(['paid', 'partially_refunded', 'refunded'].map((s) => get(`/api/admin/lg/instances?payment_status=${s}&limit=1`)));
  ok(pays.reduce((n, r) => n + r.total, 0) === all.total, `payment filters partition all orders (${pays.map((r) => r.total).join('+')} = ${all.total})`);
  const reds = await Promise.all(['not_redeemed', 'partially_redeemed', 'fully_redeemed', 'expired'].map((s) => get(`/api/admin/lg/instances?redemption_status=${s}&limit=1`)));
  ok(reds.reduce((n, r) => n + r.total, 0) === all.total, `redemption filters partition all orders (${reds.map((r) => r.total).join('+')} = ${all.total})`);
  const refundedList = await get('/api/admin/lg/instances?payment_status=refunded&limit=50');
  ok(refundedList.instances.every((i) => i.payment_status === 'refunded'), `payment=refunded returns only refunded orders (${refundedList.total})`);
  const both = await get('/api/admin/lg/instances?payment_status=paid&redemption_status=partially_redeemed&limit=50');
  ok(both.instances.every((i) => i.payment_status === 'paid' && i.redemption_status === 'partially_redeemed'), `combined filter works (${both.total} paid + partially redeemed)`);

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  await page.goto(`${ADMIN}/lg-admin/gifts`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=payment-status]').first().waitFor();
  const nPay = await page.locator('[data-testid=payment-status]').count();
  const nRed = await page.locator('[data-testid=redemption-status]').count();
  ok(nPay > 0 && nPay === nRed, `Orders list shows a payment and a redemption badge per row (${nPay}/${nRed})`);
  ok((await page.locator('[role=tab]', { hasText: 'Orders' }).count()) === 1, 'tab is called Orders');
  await page.screenshot({ path: process.env.SHOTS + '/admin-orders.png' });

  // URL filter
  await page.goto(`${ADMIN}/lg-admin/gifts?payment=refunded`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=payment-status]').first().waitFor();
  await page.waitForTimeout(800);
  const labels = await page.locator('[data-testid=payment-status]').allInnerTexts();
  ok(labels.length > 0 && labels.every((l) => l === 'Refunded'), `?payment=refunded shows only Refunded rows (${labels.length})`);

  // Detail sheet: both axes
  await page.goto(`${ADMIN}/lg-admin/gifts?payment=paid&redemption=partially_redeemed`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=payment-status]').first().waitFor();
  await page.waitForTimeout(800);
  await page.locator('button.grid.w-full').first().click();
  const axes = page.locator('[data-testid=order-status-axes]');
  await axes.waitFor();
  const text = await axes.innerText();
  ok(/Payment\s+Paid/.test(text) && /Redemption\s+Partially redeemed/.test(text), `detail shows both statuses: ${text.replace(/\n/g, ' | ')}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: process.env.SHOTS + '/admin-order-detail.png' });
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
