/**
 * scripts/verify-coming-soon-backend.mjs
 *
 * Review #30 - API + admin check for Coming Soon: sign-up dedupe (case-insensitive), consent/validation, unsubscribe,
 * re-opt-in, tip dedupe (counted), honeypot, admin list + CSV export, and the admin screen in a real browser (Dutch).
 * Creates throw-away rows (cs-verify-*) and a throw-away admin, and removes all of it afterwards.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const RUN = Date.now();
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const post = (path, body) => fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const email = `cs-verify-api-${RUN}@example.com`;
let r = await post('/api/lg/early-access', { email, first_name: 'Verify', locale: 'en', consent: true });
check('sign-up 201', r.status === 201);
r = await post('/api/lg/early-access', { email: email.toUpperCase(), consent: true });
check('same email (other case) is told it is already on the list', r.status === 200 && (await r.json()).status === 'already_subscribed');
let { data: rows } = await supabaseAdmin.from('lg_early_access_signups').select('*').eq('email_normalized', email);
check('only one row stored, name kept', rows.length === 1 && rows[0].first_name === 'Verify' && rows[0].locale === 'en');
r = await post('/api/lg/early-access', { email: `x-${RUN}@example.com`, consent: false });
check('consent required (400)', r.status === 400);
r = await post('/api/lg/early-access', { email: 'nope', consent: true });
check('invalid email (400)', r.status === 400);
r = await post('/api/lg/early-access', { email: `bot-${RUN}@example.com`, consent: true, website: 'http://spam' });
const { data: bot } = await supabaseAdmin.from('lg_early_access_signups').select('id').eq('email_normalized', `bot-${RUN}@example.com`);
check('honeypot: looks successful, nothing stored', r.status === 200 && bot.length === 0);

const token = rows[0].unsubscribe_token;
let u = await fetch(`${API}/api/lg/early-access/unsubscribe?token=${token}`);
check('unsubscribe works', u.status === 200);
({ data: rows } = await supabaseAdmin.from('lg_early_access_signups').select('unsubscribed_at').eq('email_normalized', email));
check('row marked unsubscribed', !!rows[0].unsubscribed_at);
u = await fetch(`${API}/api/lg/early-access/unsubscribe?token=wrong`);
check('wrong token -> 404', u.status === 404);
r = await post('/api/lg/early-access', { email, consent: true });
check('re-opt-in after unsubscribing is a normal sign-up (201)', r.status === 201);
({ data: rows } = await supabaseAdmin.from('lg_early_access_signups').select('unsubscribed_at').eq('email_normalized', email));
check('signing up again after unsubscribing re-opts in', rows[0].unsubscribed_at === null);

const tipName = `CS Verify Tip ${RUN}`;
r = await post('/api/lg/local-tips', { business_name: tipName, city: 'Haarlem', category: 'Cafe', reason: 'great' });
check('tip 201', r.status === 201);
r = await post('/api/lg/local-tips', { business_name: ` ${tipName.toLowerCase()} `, city: 'HAARLEM' });
const { data: tips } = await supabaseAdmin.from('lg_local_tips').select('*').ilike('business_name', `%${RUN}`);
check('same name+city stored once and counted', tips.length === 1 && tips[0].submissions_count === 2);
r = await post('/api/lg/local-tips', { business_name: 'only name' });
check('tip needs a city (400)', r.status === 400);
const { data: biz } = await supabaseAdmin.from('locations').select('id').ilike('name', `%${RUN}`);
check('a tip never creates a business', biz.length === 0);

// admin
const adminEmail = `cs-verify-admin-${RUN}@example.com`;
const created = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash('TestPass123!', 10) }).select('id').single();
const { token: at } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: 'TestPass123!' }) })).json();
const H = { Authorization: `Bearer ${at}` };
check('admin list needs auth', (await fetch(`${API}/api/admin/lg/early-access`)).status === 401);
const list = await (await fetch(`${API}/api/admin/lg/early-access?search=cs-verify-api-${RUN}`, { headers: H })).json();
check('admin list finds the sign-up', list.rows?.length === 1 && list.rows[0].email === email);
const csv = await (await fetch(`${API}/api/admin/lg/early-access/export`, { headers: H })).text();
check('CSV export has header + the sign-up', csv.includes('email,first_name,language') && csv.includes(email));
const tl = await (await fetch(`${API}/api/admin/lg/local-tips`, { headers: H })).json();
check('admin tips list has the tip', tl.rows.some((x) => x.id === tips[0].id));
const pr = await fetch(`${API}/api/admin/lg/local-tips/${tips[0].id}`, { method: 'PATCH', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'reviewed' }) });
check('admin can mark a tip reviewed', pr.status === 200);

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
try {
  await page.goto(ADMIN + '/lg-admin', { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'nl'); }, at);
  await page.goto(ADMIN + '/lg-admin/early-access', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const body = await page.locator('body').innerText();
  check('admin page (Dutch): title, tabs, export', body.includes('Vroege toegang') && body.includes('Aanmeldingen') && body.includes('Exporteer CSV'));
  check('admin page lists real sign-ups', body.includes('@'));
  await page.screenshot({ path: 'cs-admin.png' });
} finally {
  await browser.close();
  await supabaseAdmin.from('lg_early_access_signups').delete().like('email_normalized', `cs-verify-%`);
  await supabaseAdmin.from('lg_local_tips').delete().ilike('business_name', 'CS Verify%');
  await supabaseAdmin.from('admin_users').delete().eq('id', created.data.id);
}
console.log(`\n${pass} passed, ${fail} failed`);
