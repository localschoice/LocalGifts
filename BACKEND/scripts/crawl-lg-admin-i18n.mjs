/**
 * scripts/crawl-lg-admin-i18n.mjs
 *
 * Review #24 - opens every LG admin (/lg-admin) screen in Dutch and lists the visible text that is still English,
 * so the Dutch dictionary (admin/src/lib/adminI18n) can be completed from the real screens (data like business names
 * shows up too - ignore those). Creates one throw-away admin account and removes it afterwards.
 *
 * Usage: node scripts/crawl-lg-admin-i18n.mjs [outfile]   (admin on :3002, backend on :3001)
 */
import 'dotenv/config';
import fs from 'fs';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3002';
const RUN = Date.now();
const ROUTES = ['/lg-admin', '/lg-admin/gifts', '/lg-admin/gifts?tab=gift-reviews', '/lg-admin/give', '/lg-admin/give/businesses', '/lg-admin/give/gifts', '/lg-admin/give/match-preview', '/lg-admin/give/taxonomy',
  '/lg-admin/onboarding', '/lg-admin/onboarding/assisted', '/lg-admin/profile-changes', '/lg-admin/gift-changes', '/lg-admin/calendar-holidays', '/lg-admin/lg-cards', '/lg-admin/payouts',
  '/lg-admin/locations', '/lg-admin/partners', '/lg-admin/categories'];

const email = `i18n-crawl-${RUN}@example.com`;
const password = 'TestPass123!';
const created = await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash(password, 10) }).select('id').single();
if (created.error) throw created.error;
const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + '/lg-admin', { waitUntil: 'domcontentloaded' });
await page.evaluate((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'nl'); }, token);

const collect = () => page.evaluate(() => {
  const out = new Set();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    const el = n.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const t = n.nodeValue.replace(/\s+/g, ' ').trim();
    if (t.length > 1 && /[A-Za-z]{3}/.test(t)) out.add(t);
  }
  for (const el of document.querySelectorAll('[placeholder],[title],[aria-label]')) {
    for (const a of ['placeholder', 'title', 'aria-label']) { const v = el.getAttribute(a); if (v && /[A-Za-z]{3}/.test(v)) out.add(`[${a}] ${v}`); }
  }
  return [...out];
});

const report = {};
async function visit(url, label) {
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  report[label ?? url] = await collect();
}
for (const r of ROUTES) await visit(r);

// one level deeper: first clickable row/link into a detail page, where there is one
for (const [list, sel] of [['/lg-admin/onboarding', 'a[href^="/lg-admin/onboarding/"]'], ['/lg-admin/give/businesses', 'a[href*="/lg-admin/give/business/"]'], ['/lg-admin/give/gifts', 'a[href*="/lg-admin/give/gifts/"]'], ['/lg-admin/locations', 'a[href^="/lg-admin/locations/"]'], ['/lg-admin/profile-changes', 'a[href^="/lg-admin/profile-changes/"]'], ['/lg-admin/gift-changes', 'a[href^="/lg-admin/gift-changes/"]']]) {
  await page.goto(BASE + list, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const href = await page.locator(sel).first().getAttribute('href').catch(() => null);
  if (href) await visit(href, `${list} -> detail`);
}

// Open (never submit) tabs, dialogs, sheets and forms: only safe "open" style controls are clicked.
const SAFE = /^(Add|Edit|Open|View|Show|New|Details|Preview|Search|Start|Resume|Correct|Request|Cancel batch|Create (batch|payout))/i;
for (const url of ['/lg-admin/gifts', '/lg-admin/give/taxonomy', '/lg-admin/calendar-holidays', '/lg-admin/categories', '/lg-admin/partners', '/lg-admin/locations', '/lg-admin/payouts', '/lg-admin/lg-cards', '/lg-admin/onboarding/assisted', '/lg-admin/give/match-preview']) {
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const seen = new Set();
  for (let pass = 0; pass < 2; pass++) {
    const tabs = page.locator('[role=tab]');
    const nt = await tabs.count();
    for (let i = 0; i < nt; i++) { await tabs.nth(i).click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(700); report[`${url} [tab ${i}]`] = await collect(); }
    const btns = page.locator('button:visible, a[role=button]:visible');
    const nb = Math.min(await btns.count(), 40);
    for (let i = 0; i < nb; i++) {
      const b = btns.nth(i);
      const label = ((await b.innerText().catch(() => '')) || (await b.getAttribute('aria-label').catch(() => '')) || '').trim();
      if (!label || seen.has(label) || !SAFE.test(label)) continue;
      seen.add(label);
      await b.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(800);
      report[`${url} [click ${label}]`] = await collect();
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(300);
    }
  }
}

fs.writeFileSync(process.argv[2] || 'lg-admin-i18n-crawl.json', JSON.stringify(report, null, 1));
for (const [k, v] of Object.entries(report)) console.log(`\n=== ${k} (${v.length})\n` + v.join('\n'));
await browser.close();
await supabaseAdmin.from('admin_users').delete().eq('id', created.data.id);
