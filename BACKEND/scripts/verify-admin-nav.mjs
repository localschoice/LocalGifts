// Admin cleanup (client review 2023-10-26) - nav grouping check. Needs admin on :3002 and backend on :3001.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const RUN = Date.now().toString(36);
const email = `navcheck+${RUN}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const res = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) });
  const { token } = await res.json();
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem('admin_token', t), token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  await page.goto(`${ADMIN}/lg-admin`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('aside nav').waitFor();
  const labels = await page.locator('aside nav p').allInnerTexts();
  ok(labels.length === 6, `6 group headings: ${labels.join(' | ')}`);
  const links = await page.locator('aside nav a').allInnerTexts();
  ok(links.length === 20, `all 20 pages still reachable (incl. Categories and Gift options) (${links.length})`);
  ok(new Set(links).size === links.length, 'no duplicate labels');

  const activeCount = async () => page.locator('aside nav a.font-medium').count();
  await page.goto(`${ADMIN}/lg-admin/gifts`, { waitUntil: 'domcontentloaded' });
  await page.locator('aside nav').waitFor();
  await page.waitForTimeout(800);
  ok(await activeCount() === 1 && (await page.locator('aside nav a.font-medium').getAttribute('href')) === '/lg-admin/gifts', 'Gifts & Sales active alone');
  await page.goto(`${ADMIN}/lg-admin/gifts?tab=gift-reviews`, { waitUntil: 'domcontentloaded' });
  await page.locator('aside nav').waitFor();
  await page.waitForTimeout(800);
  ok(await activeCount() === 1 && (await page.locator('aside nav a.font-medium').getAttribute('href')) === '/lg-admin/gifts?tab=gift-reviews', 'Gift reviews active alone (not both)');
  await page.screenshot({ path: process.env.SHOTS + '/admin-nav.png' });
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
