/**
 * scripts/verify-point5-review-ui.mjs
 *
 * Pre-launch 50-point check #5 — real browser verification of the two UI
 * fixes: the Reject dialog now requires a reason (Send button disabled
 * until typed), and the new inline "Edit" affordance on the admin's Review
 * Detail page's Business details / First Gift sections actually saves.
 *
 * Runs from BACKEND/ (has bcrypt + @supabase/supabase-js already) but
 * imports `playwright` from local-gifts/node_modules by relative path —
 * the admin app itself has no test-runner deps of its own, and this repo
 * isn't hoisted to a shared root node_modules (confirmed: no `playwright`/
 * `bcrypt` at the repo root).
 *
 * Auth: the admin frontend stores a plain JWT in localStorage under
 * `admin_token` (admin/src/lib/api/index.js) — no cookie/session dance
 * needed, unlike the customer/business app's Supabase session. Set
 * directly after a real `/api/admin/login` call.
 *
 * Usage: node scripts/verify-point5-review-ui.mjs
 * Requires: admin dev server on :3002, backend on :3001.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3002';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #5 — Review Detail UI, real browser\n');

  // ── Real in_review business ──────────────────────────────────────────
  const ownerEmail = `point5-ui-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const regRes = await fetch(`${API}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Point5 UI Owner', email: ownerEmail, password,
      businessName: `[SMOKE TEST] Point5 UI Biz ${RUN}`, category: 'Eat & Drink',
      address: '1 UI Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Real business registers (201)', regRes.status === 201, JSON.stringify(regBody));
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${API}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  const giftRes = await fetch(`${API}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] UI Cadeau', title_en: '[SMOKE TEST] UI Gift', category: 'eat_drink', type: 'value', value_cents: 2000, price_cents: 2000 }),
  });
  const giftId = (await giftRes.json()).id;
  const submitRes = await fetch(`${API}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Business submitted for review (200)', submitRes.status === 200, await submitRes.text());

  // ── Real admin account + JWT ────────────────────────────────────────
  const adminEmail = `point5-ui-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash });
  const loginRes = await fetch(`${API}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token } = await loginRes.json();
  check('Real admin JWT obtained', typeof token === 'string' && token.length > 20);

  const browser = await chromium.launch();
  const page = await browser.newPage();

  // Land on the origin first so localStorage.setItem has somewhere to
  // write, then set the real admin_token and reload into the review page.
  await page.goto(`${BASE}/admin`);
  await page.evaluate((t) => localStorage.setItem('admin_token', t), token);
  await page.goto(`${BASE}/admin/onboarding/${partnerId}`, { waitUntil: 'networkidle' });

  check('Review Detail page loads for the real partner (business name visible)',
    (await page.locator('body').innerText()).includes(`Point5 UI Biz ${RUN}`));

  // ── Part A: Reject dialog requires a reason ──────────────────────────
  console.log('\n── Part A: Reject requires a reason (button disabled until typed) ──');
  await page.getByRole('button', { name: /^Reject$/ }).click();
  const rejectSendBtn = page.getByRole('button', { name: /^Reject$/ }).last();
  check("Reject dialog's Send button is DISABLED with an empty reason", await rejectSendBtn.isDisabled());
  await page.getByPlaceholder(/why is this being rejected/i).fill('Test rejection reason from Playwright.');
  check("Reject dialog's Send button is ENABLED once a reason is typed", await rejectSendBtn.isEnabled());
  await page.keyboard.press('Escape'); // close without actually rejecting — reused for the edit checks below

  // ── Part B: directly edit Business details ───────────────────────────
  console.log('\n── Part B: admin can directly edit Business details ──');
  await page.getByRole('button', { name: /^Edit$/ }).first().click();
  const nameInput = page.locator('input').first();
  await nameInput.fill('[SMOKE TEST] Point5 UI Biz CORRECTED');
  await page.getByRole('button', { name: /^Save$/ }).first().click();
  await page.waitForTimeout(1500);
  check('Business name correction is saved and reflected in the page',
    (await page.locator('body').innerText()).includes('Point5 UI Biz CORRECTED'));
  const { data: locAfter } = await supabaseAdmin.from('locations').select('name').eq('id', locationId).maybeSingle();
  check('DB confirms the corrected name persisted', locAfter?.name === '[SMOKE TEST] Point5 UI Biz CORRECTED', JSON.stringify(locAfter));

  // ── Part C: directly edit the Gift ───────────────────────────────────
  console.log('\n── Part C: admin can directly edit the First Gift ──');
  await page.getByRole('button', { name: /^Edit$/ }).nth(1).click(); // Business's own Edit re-appears after saving — target the Gift section's (2nd)
  const priceInput = page.locator('label:has-text("Price") + input');
  await priceInput.fill('30');
  await page.getByRole('button', { name: /^Save$/ }).click();
  await page.waitForTimeout(2500);
  const bodyAfterGiftSave = await page.locator('body').innerText();
  check('Gift price correction is saved and reflected in the page', bodyAfterGiftSave.includes('30.00'), bodyAfterGiftSave.slice(0, 400));
  const { data: giftAfter } = await supabaseAdmin.from('gifts').select('price_cents').eq('id', giftId).maybeSingle();
  check('DB confirms the corrected price persisted', giftAfter?.price_cents === 3000, JSON.stringify(giftAfter));

  await browser.close();

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  // ── Cleanup — no onboarding decision (approve/reject/request-changes)
  // was actually submitted by this script (the Reject dialog was closed
  // via Escape, never sent), so no audit_events row was written and this
  // business is fully deletable, unlike the API-level test's fixtures. ──
  console.log('Cleaning up…');
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  const { error: partnerErr } = await supabaseAdmin.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId);
  if (!partnerErr) {
    await supabaseAdmin.from('gifts').delete().eq('id', giftId);
    await supabaseAdmin.from('locations').delete().eq('id', locationId);
    await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  } else {
    console.log(`  (partner still referenced — ${partnerErr.message} — left in place, tagged [SMOKE TEST])`);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
