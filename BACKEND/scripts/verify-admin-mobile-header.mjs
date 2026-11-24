// Admin cleanup - page header on small screens. Needs admin on :3002 and backend on :3001.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const email = `mobilehdr+${Date.now().toString(36)}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();
  const gifts = await (await fetch(`${API}/api/admin/lg/gifts?status=published&limit=100`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const longGift = gifts.gifts.find((g) => /SMOKE TEST/.test(g.title_en ?? '')) ?? gifts.gifts[0];

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  await page.goto(`${ADMIN}/lg-admin/give/gifts/${longGift.id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const h1 = page.locator('h1').first();
  await h1.waitFor();
  await page.waitForTimeout(1500);
  const hdr = page.locator('h1').first().locator('xpath=ancestor::div[contains(@class,"border-b")][1]');
  const box = await hdr.boundingBox();
  const h1box = await h1.boundingBox();
  const pause = await page.locator('button:has-text("Pause"), button:has-text("Publish")').first().boundingBox();
  ok(box.width <= 390 + 1, `header fits the screen width (${Math.round(box.width)}px)`);
  ok(h1box.width > 250, `title uses the full width instead of a narrow column (${Math.round(h1box.width)}px)`);
  ok(pause.y > h1box.y + h1box.height - 2, 'actions sit below the title (stacked)');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');
  ok((await hdr.evaluate((el) => getComputedStyle(el).position)) !== 'sticky', 'header is not sticky on phones');
  await page.screenshot({ path: process.env.SHOTS + '/admin-mobile-gift-header.png' });

  for (const path of ['/lg-admin/payouts', '/lg-admin/onboarding', '/lg-admin/gifts']) {
    await page.goto(`${ADMIN}${path}`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor();
    await page.waitForTimeout(800);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path}: no horizontal scroll at 390px`);
  }
  await page.screenshot({ path: process.env.SHOTS + '/admin-mobile-other.png' });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${ADMIN}/lg-admin/give/gifts/${longGift.id}`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor();
  await page.waitForTimeout(1200);
  const h2 = await page.locator('h1').first().boundingBox();
  const pause2 = await page.locator('button:has-text("Pause"), button:has-text("Publish")').first().boundingBox();
  ok(Math.abs((pause2.y + pause2.height / 2) - (h2.y + h2.height / 2)) < 40, 'desktop: title and actions stay on one row');
  const hdr2 = page.locator('h1').first().locator('xpath=ancestor::div[contains(@class,"border-b")][1]');
  ok((await hdr2.evaluate((el) => getComputedStyle(el).position)) === 'sticky', 'desktop: header is still sticky');
  await page.screenshot({ path: process.env.SHOTS + '/admin-desktop-gift-header.png' });
} finally {
  await browser?.close();
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
