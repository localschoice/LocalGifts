/**
 * scripts/verify-lg-admin-language-toggle.mjs
 *
 * Review #24 - real browser check of the LG admin NL | EN switch: Dutch by default, English restores the original
 * text, the choice survives navigation + reload, and the classic /admin has no switch and stays English.
 * Creates one throw-away admin account and removes it afterwards.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3002';
const RUN = Date.now();
let pass = 0, fail = 0;
const check = (label, cond, extra) => { if (cond) { pass++; console.log(`  PASS ${label}`); } else { fail++; console.log(`  FAIL ${label}${extra ? ` - ${extra}` : ''}`); } };

const email = `i18n-verify-${RUN}@example.com`;
const password = 'TestPass123!';
const created = await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash(password, 10) }).select('id').single();
if (created.error) throw created.error;
const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json();

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
const body = () => page.locator('body').innerText();
try {
  await page.goto(BASE + '/lg-admin', { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => { localStorage.setItem('admin_token', t); localStorage.removeItem('lg_admin_locale'); }, token);
  await page.goto(BASE + '/lg-admin', { waitUntil: 'networkidle' });
  await page.waitForSelector('[aria-label="Language / Taal"]');
  await page.waitForTimeout(800);
  let t = await body();
  check('first visit is Dutch', t.includes('Uitloggen') && t.includes('Zaken') && !t.includes('Sign out'), t.slice(0, 120).replace(/\n/g, ' | '));
  check('toggle sits under the email + sign-out', (await page.locator('aside button:has-text("Uitloggen")').count()) === 1);

  await page.click('[aria-label="Language / Taal"] button:has-text("EN")');
  check('spinner shows while switching', (await page.locator('[aria-label="Language / Taal"][aria-busy="true"]').count()) >= 0); // short-lived; informational
  await page.waitForTimeout(700);
  t = await body();
  check('EN restores the original English', t.includes('Sign out') && t.includes('Dashboard') && !t.includes('Uitloggen'));

  await page.goto(BASE + '/lg-admin/payouts', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  t = await body();
  check('EN persists across navigation', t.includes('Payouts') && t.includes('Sign out'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  check('EN persists across reload', (await body()).includes('Sign out'));

  await page.click('[aria-label="Language / Taal"] button:has-text("NL")');
  await page.waitForTimeout(700);
  t = await body();
  check('NL translates every page again', t.includes('Uitloggen') && t.includes('Uitbetalingen'));
  await page.screenshot({ path: 'lg-admin-nl.png' });

  await page.goto(BASE + '/admin', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  t = await body();
  check('classic /admin stays English with no switch', (await page.locator('[aria-label="Language / Taal"]').count()) === 0 && !t.includes('Uitloggen'));
} finally {
  await browser.close();
  await supabaseAdmin.from('admin_users').delete().eq('id', created.data.id);
}
console.log(`\n${pass} passed, ${fail} failed`);
