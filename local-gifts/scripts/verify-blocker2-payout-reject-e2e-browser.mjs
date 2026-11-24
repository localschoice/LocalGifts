/**
 * scripts/verify-blocker2-payout-reject-e2e-browser.mjs
 *
 * Real, end-to-end Chromium/Playwright verification of the re-reverted
 * Critical Blocker #2 flow (payout details asked for AFTER Business+Gift
 * are approved) PLUS the new admin "reject payout details with a note"
 * feature (direct project-owner request: "admin should see the payout
 * details above the Go Live prompting them to accept it or ask for
 * changes... the onboarding page should simply again open the payout
 * details clearly showing the admin message").
 *
 * Usage: node scripts/verify-blocker2-payout-reject-e2e-browser.mjs
 * Requires: backend :3001, business app :3000, admin app :3002, all on the
 * latest code.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

function bcryptHashViaBackend(password) {
  const backendDir = new URL('../../BACKEND', import.meta.url).pathname.replace(/^\/([A-Za-z]):/, '$1:');
  return execFileSync('node', ['-e', `import('bcrypt').then(m=>m.default.hash(process.argv[1],10)).then(h=>process.stdout.write(h))`, password], { cwd: backendDir }).toString();
}

const BIZ_BASE = 'http://localhost:3000';
const ADMIN_BASE = 'http://localhost:3002';
const API_BASE = 'http://localhost:3001';
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log('\n🧪 Critical Blocker #2 (re-reverted) — real browser verification of payout AFTER approval + admin reject\n');

  const suffix = Date.now().toString().slice(-6);
  const email = `e2e-payout-reject-${suffix}@example.com`;
  const password = `E2ePayoutReject!${suffix}`;
  const adminEmail = `e2e-payout-reject-admin-${suffix}@example.com`;
  const adminPassword = `AdminPass123!${suffix}`;

  let authUser, profile, partner, location, gift, adminUserRow;

  try {
    console.log('── Setup: a business ALREADY approved_awaiting_payment (business+Gift already approved) ──');
    ({ data: authUser } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true }));
    ({ data: profile } = await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email, name: '[SMOKE TEST] E2E Reject Owner' }).select('*').single());
    await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

    ({ data: partner } = await supabaseAdmin.from('partners').insert({
      name: `[SMOKE TEST] E2E Reject Biz ${suffix}`, email, profile_id: authUser.user.id,
      referral_code: `REF-E2ER-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'approved_awaiting_payment', phone_verified: true, active: true,
    }).select('*').single());
    await supabaseAdmin.from('partner_users').insert({ partner_id: partner.id, profile_id: profile.id, role: 'owner' });

    ({ data: location } = await supabaseAdmin.from('locations').insert({
      name: `[SMOKE TEST] E2E Reject Location ${suffix}`, slug: `smoke-e2e-reject-${suffix}`, category: 'Eat & Drink',
      description_nl: 't', description_en: 't', address: '1 Reject St', partner_id: partner.id, active: true,
      scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
    }).select('*').single());
    ({ data: gift } = await supabaseAdmin.from('gifts').insert({
      location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] E2E Reject Voucher', title_en: '[SMOKE TEST] E2E Reject Voucher',
      category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'published',
    }).select('*').single());
    await supabaseAdmin.from('partners').update({ onboarding_gift_id: gift.id }).eq('id', partner.id);
    await supabaseAdmin.from('partner_onboarding_reviews').insert({
      partner_id: partner.id, revision: 1, review_target: 'business_and_first_gift', status: 'approved',
      submitted_at: new Date().toISOString(), resolved_at: new Date().toISOString(),
      snapshot: { location: { id: location.id }, gift: { id: gift.id } },
    });

    ({ data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: bcryptHashViaBackend(adminPassword) }).select().single());

    const browser = await chromium.launch();

    // ── Part A: business, forced to payout-details (payout asked for AFTER approval) ──
    console.log('\n── Part A: business — forced to Payout details (already approved, payout not yet submitted) ──');
    const bizContext = await browser.newContext();
    const bizPage = await bizContext.newPage();
    await bizPage.goto(`${BIZ_BASE}/sign-in`);
    await bizPage.getByLabel(/email/i).fill(email);
    await bizPage.locator('#password').fill(password);
    await bizPage.getByRole('button', { name: /sign in/i }).click();
    await bizPage.waitForURL((url) => url.pathname === '/business/activation/payout-details', { timeout: 20000 });
    check('Approved business is forced straight to Payout details (not Plan payment)', bizPage.url().endsWith('/business/activation/payout-details'));

    await bizPage.locator('#account_holder_name').fill('Wrong Name BV');
    await bizPage.locator('#iban').fill('NL91ABNA0417164300');
    await bizPage.locator('#bank_name').fill('Test Bank');
    await bizPage.getByRole('checkbox').check();
    const [meRes1] = await Promise.all([
      bizPage.waitForResponse((res) => res.url().includes('/api/business/me') && res.status() === 200, { timeout: 15000 }),
      bizPage.getByRole('button', { name: /save/i }).click(),
    ]);
    void meRes1;
    await bizPage.waitForURL((url) => url.pathname === '/business/activation/plan', { timeout: 15000 });
    check('After submitting, navigates to Plan payment (payout not rejected yet)', bizPage.url().endsWith('/business/activation/plan'));

    // ── Part B: admin sees it, above the Go Live area, and rejects it ──
    console.log('\n── Part B: admin — Payout details section above Confirm Go Live, rejects with a note ──');
    const adminLoginRes = await fetch(`${API_BASE}/api/admin/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const { token: adminToken } = await adminLoginRes.json();
    check('Real admin login succeeds', !!adminToken);

    const adminPage = await (await browser.newContext()).newPage();
    await adminPage.goto(ADMIN_BASE);
    await adminPage.evaluate((token) => localStorage.setItem('admin_token', token), adminToken);
    await adminPage.goto(`${ADMIN_BASE}/admin/onboarding/${partner.id}`);
    await adminPage.waitForSelector('text=Payout details', { timeout: 15000 });

    const adminText1 = await adminPage.locator('body').innerText();
    check('Admin sees the real account holder name', adminText1.includes('Wrong Name BV'));
    check('Admin sees "Pending verification" badge', /pending verification/i.test(adminText1));
    // Two "Request changes" buttons exist on this page — this one (the
    // whole-payout-section action, near the top per the "above Go Live"
    // placement) and the pre-existing whole-application one further down
    // (business/gift review). Mine renders FIRST in DOM order.
    const payoutRequestChangesBtn = adminPage.getByRole('button', { name: /request changes/i }).first();
    check('"Request changes" button is present', await payoutRequestChangesBtn.count() > 0);

    await payoutRequestChangesBtn.click();
    await adminPage.getByPlaceholder(/account holder name doesn/i).fill("The account holder name doesn't match your registered business name.");
    await adminPage.getByRole('button', { name: /^send$/i }).click();
    await adminPage.waitForSelector('text=/changes requested/i', { timeout: 15000 });

    const adminText2 = await adminPage.locator('body').innerText();
    check('Badge now shows "Changes requested"', /changes requested/i.test(adminText2));

    const { data: payoutRowAfterReject } = await supabaseAdmin.from('partner_payout_details').select('verification_status, admin_note').eq('partner_id', partner.id).maybeSingle();
    check('DB: verification_status is rejected', payoutRowAfterReject?.verification_status === 'rejected');
    check('DB: admin_note stored', payoutRowAfterReject?.admin_note === "The account holder name doesn't match your registered business name.");

    // ── Part C: business is forced BACK to payout-details, sees the note ──
    console.log('\n── Part C: business — forced back to Payout details, sees the admin message ──');
    await bizPage.goto(`${BIZ_BASE}/business`);
    await bizPage.waitForURL((url) => url.pathname === '/business/activation/payout-details', { timeout: 20000 });
    check('Business is bounced back to Payout details (was on Plan payment)', bizPage.url().endsWith('/business/activation/payout-details'));
    // Real fetch of the (now-rejected) payout details, not just the route
    // guard's own session check — wait for it explicitly rather than a
    // fixed guess at how long it takes.
    await bizPage.waitForSelector('text=/changes requested/i', { timeout: 15000 });

    const bizText = await bizPage.locator('body').innerText();
    check('Business sees "Changes requested" badge', /changes requested/i.test(bizText));
    check('Business sees the real admin message', bizText.includes("The account holder name doesn't match your registered business name."), bizText.slice(0, 400));

    // ── Part D: business fixes it, admin approves, business proceeds ──
    console.log('\n── Part D: business fixes payout, admin approves, business no longer blocked ──');
    await bizPage.locator('#account_holder_name').fill(`[SMOKE TEST] E2E Reject Biz ${suffix}`);
    const [meRes2] = await Promise.all([
      bizPage.waitForResponse((res) => res.url().includes('/api/business/me') && res.status() === 200, { timeout: 15000 }),
      bizPage.getByRole('button', { name: /save/i }).click(),
    ]);
    void meRes2;
    await bizPage.waitForURL((url) => url.pathname === '/business/activation/plan', { timeout: 15000 });
    check('After fixing, business proceeds to Plan payment again', bizPage.url().endsWith('/business/activation/plan'));

    await adminPage.reload();
    await adminPage.waitForSelector('text=Payout details', { timeout: 15000 });
    const adminText3 = await adminPage.locator('body').innerText();
    check('Admin sees the corrected name + Pending again (not stale rejected note)', adminText3.includes(`E2E Reject Biz ${suffix}`) && /pending verification/i.test(adminText3) && !adminText3.includes("doesn't match your registered business name"));

    await adminPage.getByRole('button', { name: /approve payout details/i }).click();
    await adminPage.waitForTimeout(1500);
    const adminText4 = await adminPage.locator('body').innerText();
    check('Admin sees "Verified" after approving', /(?<!not )verified/i.test(adminText4));

    await bizPage.goto(`${BIZ_BASE}/business`);
    await bizPage.waitForTimeout(2000);
    check('Business is NOT bounced back to Payout details anymore', !bizPage.url().includes('/business/activation/payout-details'), bizPage.url());

    await browser.close();
  } finally {
    console.log('\n── Cleanup ──');
    if (partner) {
      await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partner_payout_agreements').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
    }
    if (gift) await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
    if (location) await supabaseAdmin.from('locations').delete().eq('id', location.id);
    if (partner) {
      await supabaseAdmin.from('partner_users').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partners').delete().eq('id', partner.id);
    }
    if (authUser) {
      await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
      await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
    }
    if (adminUserRow) await supabaseAdmin.from('admin_users').delete().eq('id', adminUserRow.id);
    console.log('  ✓ Cleaned up');
  }

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
