/**
 * scripts/verify-point3-admin-full-control.mjs
 *
 * Client doc "3 Critical blockers" — point 3, "Admin must have full manual
 * control over ALL Business data." Real browser verification (not just
 * lint/build) of everything built for this on the Onboarding Review page:
 *
 * 1. Admin can edit Business/Gift fields at ANY onboarding status, not just
 *    `in_review` (the old restriction was removed) — tested here at
 *    `approved_awaiting_payment`, specifically because that's the ONE
 *    status the old code explicitly blocked editing at.
 * 2. Admin can directly enter payout/bank details on the business's behalf
 *    (not just verify/reject what the business itself submitted) — saved
 *    as already-verified.
 * 3. Admin can view and cancel a business's subscription, correctly
 *    attributed to ACTOR_TYPE.ADMIN in the audit trail (not SYSTEM).
 * 4. "Open full editor" links point at the real, existing Location/Gift
 *    admin editors (not re-implemented fields).
 *
 * Every real write above is confirmed against the DB directly afterward —
 * not just "the page didn't show an error."
 *
 * Auth: same technique as verify-point5-review-ui.mjs — a real
 * `/api/admin/login` JWT written straight into localStorage's `admin_token`
 * (admin/src/lib/api/index.js), no cookie dance needed.
 *
 * Usage: node scripts/verify-point3-admin-full-control.mjs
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

// Polls page text instead of a fixed sleep — real saves go through a
// mutation + cache invalidation + refetch, whose timing shouldn't be
// guessed at with a magic number.
async function waitForText(page, text, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await page.locator('body').innerText()).includes(text)) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

async function main() {
  console.log('\n🧪 Point 3 — Admin full manual control over Business data, real browser\n');

  // ── Real business, submitted, approved (→ approved_awaiting_payment) ──────
  const ownerEmail = `point3-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const regRes = await fetch(`${API}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Point3 Owner', email: ownerEmail, password,
      businessName: `[SMOKE TEST] Point3 Biz ${RUN}`, category: 'Eat & Drink',
      address: '1 Control Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
      termsAccepted: true,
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
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Control Cadeau', title_en: '[SMOKE TEST] Control Gift', category: 'eat_drink', type: 'value', value_cents: 2500, price_cents: 2500 }),
  });
  const giftBody = await giftRes.json();
  check('Gift created (201)', giftRes.status === 201, JSON.stringify(giftBody));
  const giftId = giftBody.id;
  const submitRes = await fetch(`${API}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Business submitted for review (200)', submitRes.status === 200, await submitRes.text());

  // Real admin account + JWT
  const adminEmail = `point3-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  const { data: adminRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash }).select().single();
  const loginRes = await fetch(`${API}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token } = await loginRes.json();
  check('Real admin JWT obtained', typeof token === 'string' && token.length > 20);

  // Verify + approve — needs at least one verification flag true first.
  await supabaseAdmin.from('partners').update({ phone_verified: true }).eq('id', partnerId);
  const approveRes = await fetch(`${API}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  check('Admin approves onboarding (200) → approved_awaiting_payment', approveRes.status === 200, await approveRes.text());
  const { data: partnerAfterApprove } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('DB confirms status === approved_awaiting_payment', partnerAfterApprove?.onboarding_status === 'approved_awaiting_payment', JSON.stringify(partnerAfterApprove));

  // Give this partner a real (fake-Mollie) active subscription to test the
  // new Subscription section against — mollie_subscription_id/customer_id
  // left null so cancelSubscription skips the real Mollie API call.
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900,
    current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
  });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.log('  [pageerror]', err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') console.log('  [console.error]', msg.text()); });
  await page.goto(`${BASE}/admin`);
  await page.evaluate((t) => localStorage.setItem('admin_token', t), token);
  await page.goto(`${BASE}/admin/onboarding/${partnerId}`, { waitUntil: 'networkidle' });

  check('Review Detail page loads at approved_awaiting_payment (business name visible)',
    (await page.locator('body').innerText()).includes(`Point3 Biz ${RUN}`));

  // ── Part A: edit Business/Gift fields OUTSIDE in_review (the old block) ──
  // Scoped to each Section's own header row (the row containing that
  // Section's title text) rather than a raw `.nth(N)` button index — the
  // page has several "Edit"-labeled buttons (Business, Gift) plus
  // "Open full editor" links; an index-based selector breaks the moment
  // any section is reordered or a new one added.
  console.log('\n── Part A: admin can edit Business/Gift fields at approved_awaiting_payment (not just in_review) ──');
  const businessHeaderRow = page.locator('div.flex.items-center.justify-between', { hasText: 'Business details' });
  await businessHeaderRow.getByRole('button', { name: /^Edit$/ }).click();
  await page.locator('input').first().fill('[SMOKE TEST] Point3 Biz CORRECTED');
  await page.getByRole('button', { name: /^Save$/ }).click();
  check('Business name correction saved while NOT in_review', await waitForText(page, 'Point3 Biz CORRECTED'));
  const { data: locAfter } = await supabaseAdmin.from('locations').select('name').eq('id', locationId).maybeSingle();
  check('DB confirms the corrected name persisted', locAfter?.name === '[SMOKE TEST] Point3 Biz CORRECTED', JSON.stringify(locAfter));
  const { data: auditLocation } = await supabaseAdmin.from('audit_events').select('action, actor_type').eq('partner_id', partnerId).eq('action', 'location_fields_updated').order('created_at', { ascending: false }).limit(1).maybeSingle();
  check('A real location_fields_updated audit row was written, actor=admin', auditLocation?.actor_type === 'admin', JSON.stringify(auditLocation));

  const giftHeaderRow = page.locator('div.flex.items-center.justify-between', { hasText: 'First Gift' });
  await giftHeaderRow.getByRole('button', { name: /^Edit$/ }).click();
  await page.locator('label:has-text("Price") + input').fill('35');
  await page.getByRole('button', { name: /^Save$/ }).click();
  check('Gift price correction saved while NOT in_review', await waitForText(page, '35.00'));
  const { data: giftAfter } = await supabaseAdmin.from('gifts').select('price_cents').eq('id', giftId).maybeSingle();
  check('DB confirms the corrected Gift price persisted', giftAfter?.price_cents === 3500, JSON.stringify(giftAfter));

  // ── Part B: admin directly enters payout details ──────────────────────────
  console.log('\n── Part B: admin can directly enter payout/bank details ──');
  const payoutHeaderRow = page.locator('div.flex.items-center.justify-between', { hasText: 'Payout details' });
  const payoutSection = payoutHeaderRow.locator('xpath=..'); // the PayoutDetailsSection's own outer card, one level up from its header row
  await payoutHeaderRow.getByRole('button', { name: /Enter manually/i }).click();
  const payoutInputs = payoutSection.locator('input');
  await payoutInputs.nth(0).fill('Point3 Test Holder');
  await payoutInputs.nth(1).fill('NL91ABNA0417164300');
  await payoutInputs.nth(2).fill('Test Bank');
  await payoutSection.getByRole('button', { name: /Save & verify/i }).click();
  const payoutSaved = await waitForText(page, 'Verified');
  check('Payout section shows "Verified" after admin entry', payoutSaved, (await page.locator('body').innerText()).slice(0, 300));
  const { data: payoutAfter } = await supabaseAdmin.from('partner_payout_details').select('account_holder_name, iban, verification_status').eq('partner_id', partnerId).maybeSingle();
  check('DB confirms payout details saved + auto-verified', payoutAfter?.verification_status === 'verified' && payoutAfter?.iban === 'NL91ABNA0417164300', JSON.stringify(payoutAfter));
  const { data: auditPayout } = await supabaseAdmin.from('audit_events').select('action, actor_type').eq('partner_id', partnerId).eq('action', 'payout_details_admin_edited').order('created_at', { ascending: false }).limit(1).maybeSingle();
  check('A real payout_details_admin_edited audit row was written, actor=admin', auditPayout?.actor_type === 'admin', JSON.stringify(auditPayout));

  // ── Part C: admin cancels the business's subscription ─────────────────────
  console.log('\n── Part C: admin can view and cancel a business subscription ──');
  await page.reload({ waitUntil: 'networkidle' });
  const bodyWithSub = await page.locator('body').innerText();
  check('Subscription section shows the real plan/status', bodyWithSub.includes('Day One') && bodyWithSub.includes('active'), bodyWithSub.slice(0, 500));
  await page.getByRole('button', { name: /Cancel subscription/i }).first().click();
  await page.getByRole('button', { name: /Cancel subscription/i }).last().click();
  await waitForText(page, 'Cancelled');
  const { data: subAfter } = await supabaseAdmin.from('lg_subscriptions').select('status, cancel_at_period_end').eq('partner_id', partnerId).maybeSingle();
  check('DB confirms subscription cancelled', subAfter?.status === 'cancelled' && subAfter?.cancel_at_period_end === true, JSON.stringify(subAfter));
  const { data: auditSub } = await supabaseAdmin.from('audit_events').select('action, actor_type').eq('partner_id', partnerId).eq('action', 'subscription_cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle();
  check('A real subscription_cancelled audit row was written, actor=admin (not system)', auditSub?.actor_type === 'admin', JSON.stringify(auditSub));

  // ── Part D: "Open full editor" links point at the real editors ───────────
  console.log('\n── Part D: "Open full editor" links target the real Location/Gift editors ──');
  const locationEditorHref = await page.getByRole('link', { name: /Open full editor/i }).first().getAttribute('href');
  check(`Business "Open full editor" links to /admin/locations/${locationId}`, locationEditorHref === `/admin/locations/${locationId}`, locationEditorHref);
  const giftEditorHref = await page.getByRole('link', { name: /Open full editor/i }).last().getAttribute('href');
  check(`Gift "Open full editor" links to /admin/give/gifts/${giftId}`, giftEditorHref === `/admin/give/gifts/${giftId}`, giftEditorHref);

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  // ── Cleanup — disclosed limitation, same as every other test that reaches
  // a real audit-writing action: audit_events is immutable (no DELETE), and
  // partners.reviewed_by/onboarding_gift_id FKs cascade that immutability
  // upward. This script deliberately performs 3 real audited admin actions
  // (edit, payout entry, subscription cancel) plus the approve decision
  // itself — this test partner + admin account will remain permanently in
  // Supabase, tagged [SMOKE TEST], same as every other test in this project
  // that verifies a real audited action rather than a no-op dry run. ──
  console.log('Cleaning up what CAN be cleaned…');
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  console.log('  (partners/locations/gifts/admin_users left in place — audit_events immutability strands them, see comment above)\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
