// Admin cleanup (client review 2023-10-26) - Gift management: review actions, statuses, publication controls.
// Needs admin on :3002 and backend on :3001. Writes only temporary rows (a non-live fixture partner whose
// approve is blocked before anything is written) and a temporary admin; both are deleted at the end.
// The Approve / Request-changes outcome screens use mocked network responses so no real Gift is published.
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const RUN = Date.now().toString(36);
const email = `giftmgmt+${RUN}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let partnerId, locationId, giftId, reviewId, browser;
try {
  const { token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json();

  // --- Backend guard: a Gift of a NON-live business cannot be approved/published
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] GiftMgmt ${RUN}`, email: `giftmgmt-biz-${RUN}@example.com`, referral_code: crypto.randomBytes(6).toString('hex'),
    dashboard_token: crypto.randomBytes(32).toString('hex'), active: true, status: 'active', onboarding_status: 'in_review', phone_verified: true,
  }).select().single();
  partnerId = partner.id;
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] GiftMgmt ${RUN}`, slug: `smoke-giftmgmt-${RUN}`, category: 'Eat & Drink', description_nl: 't', description_en: 't', address: '1 Test St',
    active: true, partner_id: partnerId, scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  locationId = location.id;
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: locationId, type: 'value', title_nl: '[SMOKE TEST] Gift', title_en: '[SMOKE TEST] Gift', category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'draft',
  }).select().single();
  giftId = gift.id;
  const { data: review } = await supabaseAdmin.from('gift_review_requests').insert({ gift_id: giftId, partner_id: partnerId, location_id: locationId, status: 'pending' }).select().single();
  reviewId = review.id;

  const res = await fetch(`${API}/api/admin/lg/gift-reviews/${reviewId}/approve`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json();
  ok(res.status === 409 && body.error === 'business_not_live', `approve under a non-live business is refused (${res.status} ${body.error})`);
  const { data: after } = await supabaseAdmin.from('gifts').select('status').eq('id', giftId).single();
  ok(after.status === 'draft', 'the Gift stays a draft');
  const { data: rv } = await supabaseAdmin.from('gift_review_requests').select('status').eq('id', reviewId).single();
  ok(rv.status === 'pending', 'the review stays pending');

  const list = await (await fetch(`${API}/api/admin/lg/gift-reviews?status=pending&limit=50`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const mine = list.reviews.find((r) => r.id === reviewId);
  ok(mine?.partner?.onboarding_status === 'in_review', 'review list exposes the business onboarding status');

  // --- UI
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  // Real list; the non-live fixture review: Approve disabled + banner
  await page.goto(`${ADMIN}/lg-admin/gifts?tab=gift-reviews`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator(`text=[SMOKE TEST] Gift`).first().waitFor();
  await page.locator('button', { hasText: '[SMOKE TEST] Gift' }).first().click();
  await page.locator('text=Open full Gift').waitFor();
  ok(await page.locator('button:has-text("Approve & publish")').first().isDisabled(), 'non-live business: Approve & publish is disabled');
  ok(await page.locator('text=not LIVE yet').count() === 1, 'non-live business: explanation shown');
  ok(await page.locator('button:has-text("Request changes")').first().isEnabled(), 'Request changes stays available');
  const href = await page.locator('a:has-text("Open full Gift")').getAttribute('href');
  ok(href === `/lg-admin/give/gifts/${giftId}`, `Open full Gift link goes to the Gift page (${href})`);
  await page.screenshot({ path: process.env.SHOTS + '/admin-gift-review-blocked.png' });
  await page.keyboard.press('Escape');

  // Mocked live review: outcome screens (no real writes)
  const fake = (id, title) => ({ id, gift_id: giftId, status: 'pending', note: null, escalation_reason: null, requested_at: new Date().toISOString(),
    gift: { id: giftId, type: 'value', title_en: title, title_nl: title, category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'draft' },
    location: { id: locationId, name: 'Mock Place' }, partner: { id: partnerId, name: 'Mock Biz', onboarding_status: 'live' } });
  const mocked = new Map();
  await page.route('**/api/admin/lg/gift-reviews?*', (route) => route.fulfill({ json: { reviews: [fake('mock-approve', 'Mock gift A'), fake('mock-changes', 'Mock gift B')], total: 2, page: 1, limit: 50 } }));
  await page.route('**/api/admin/lg/gift-reviews/mock-*/approve', (route) => { mocked.set('approve', true); route.fulfill({ json: { id: 'mock-approve', status: 'approved' } }); });
  await page.route('**/api/admin/lg/gift-reviews/mock-*/reject', (route) => { mocked.set('reject', route.request().postDataJSON()); route.fulfill({ json: { id: 'mock-changes', status: 'rejected' } }); });
  await page.goto(`${ADMIN}/lg-admin/gifts?tab=gift-reviews`, { waitUntil: 'domcontentloaded' });
  await page.locator('button', { hasText: 'Mock gift A' }).waitFor();

  await page.locator('button', { hasText: 'Mock gift A' }).click();
  await page.locator('button:has-text("Approve & publish")').first().click();
  await page.locator('text=Approve and publish this Gift?').waitFor();
  ok(!mocked.has('approve'), 'Approve asks for confirmation first (nothing sent yet)');
  await page.locator('[role=dialog]:has-text("Approve and publish this Gift?") button:has-text("Approve & publish")').click();
  await page.locator('[data-testid=gift-review-outcome]').waitFor();
  ok(mocked.has('approve') && /approved and published/i.test(await page.locator('[data-testid=gift-review-outcome]').innerText()), 'after confirming: result screen "Gift approved and published"');
  await page.screenshot({ path: process.env.SHOTS + '/admin-gift-review-approved.png' });
  await page.locator('button:has-text("Back to Gift reviews")').click();

  await page.locator('button', { hasText: 'Mock gift B' }).click();
  await page.locator('button:has-text("Request changes")').first().click();
  const sendBtn = page.locator('[role=dialog]:has-text("Request changes to this Gift?") button:has-text("Request changes")');
  ok(await sendBtn.isDisabled(), 'Request changes needs a reason (button disabled while empty)');
  await page.locator('[role=dialog]:has-text("Request changes to this Gift?") textarea').fill('Please add the opening conditions.');
  await sendBtn.click();
  await page.locator('[data-testid=gift-review-outcome]').waitFor();
  ok(mocked.get('reject')?.note === 'Please add the opening conditions.' && /changes requested/i.test(await page.locator('[data-testid=gift-review-outcome]').innerText()), 'reason sent; result screen "Changes requested"');

  // Gift list -> full Gift page (publish / pause live there)
  await page.unroute('**/api/admin/lg/gift-reviews?*');
  await page.goto(`${ADMIN}/lg-admin/gifts?tab=templates`, { waitUntil: 'domcontentloaded' });
  const firstLink = page.locator('[data-testid=gift-row-link]').first();
  await firstLink.waitFor();
  const linkHref = await firstLink.getAttribute('href');
  ok(/^\/lg-admin\/give\/gifts\/[0-9a-f-]{36}$/.test(linkHref), `Gift list rows open the full Gift page (${linkHref})`);
  await firstLink.click();
  await page.waitForURL(/\/lg-admin\/give\/gifts\//);
  await page.locator('button:has-text("Pause"), button:has-text("Publish")').first().waitFor();
  ok(true, 'Gift page has its Publish / Pause control');
  await page.screenshot({ path: process.env.SHOTS + '/admin-gift-page.png' });
} finally {
  await browser?.close();
  if (reviewId) await supabaseAdmin.from('gift_review_requests').delete().eq('id', reviewId);
  if (giftId) await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  if (locationId) await supabaseAdmin.from('locations').delete().eq('id', locationId);
  if (partnerId) await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
