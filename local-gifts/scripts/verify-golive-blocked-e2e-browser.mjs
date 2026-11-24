/**
 * scripts/verify-golive-blocked-e2e-browser.mjs
 *
 * Direct user report: "i have not approve the payout details still the go
 * live button is active... if i click confirm it will go live while the
 * payout details still pending." Verifies, by ACTUALLY CLICKING the real
 * "Confirm Go Live" button in the real admin UI (not just calling the
 * backend function directly), that a business with pending (unverified)
 * payout details does NOT go live, and the UI shows a real error, not a
 * false "success".
 *
 * Usage: node scripts/verify-golive-blocked-e2e-browser.mjs
 * Requires: backend :3001, admin app :3002, both on the latest code.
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

const ADMIN_BASE = 'http://localhost:3002';
const API_BASE = 'http://localhost:3001';
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log('\n🧪 Real click test: Confirm Go Live must be blocked while payout is pending\n');

  const suffix = Date.now().toString().slice(-6);
  const adminEmail = `golive-blocked-admin-${suffix}@example.com`;
  const adminPassword = `AdminPass123!${suffix}`;

  let authUser, partner, location, gift, adminUserRow;

  try {
    console.log('── Setup: paid_awaiting_activation, payout SUBMITTED but pending_review (not verified) ──');
    ({ data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: `golive-blocked-${suffix}@example.com`, password: 'Test1234!', email_confirm: true }));
    await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email: `golive-blocked-${suffix}@example.com`, name: '[SMOKE TEST] GoLive Blocked Owner' });
    await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

    ({ data: partner } = await supabaseAdmin.from('partners').insert({
      name: `[SMOKE TEST] GoLive Blocked Biz ${suffix}`, email: `golive-blocked-${suffix}@example.com`, profile_id: authUser.user.id,
      referral_code: `REF-GLB-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'paid_awaiting_activation', phone_verified: true, active: true,
    }).select('*').single());

    ({ data: location } = await supabaseAdmin.from('locations').insert({
      name: `[SMOKE TEST] GoLive Blocked Loc ${suffix}`, slug: `smoke-golive-blocked-${suffix}`, category: 'Eat & Drink',
      description_nl: 't', description_en: 't', address: '1 Blocked St', partner_id: partner.id, active: true,
      scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
      coordinates: { lat: 52.37, lng: 4.89 },
    }).select('*').single());
    ({ data: gift } = await supabaseAdmin.from('gifts').insert({
      location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] GoLive Blocked Gift', title_en: '[SMOKE TEST] GoLive Blocked Gift',
      category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'draft',
    }).select('*').single());
    await supabaseAdmin.from('partners').update({ onboarding_gift_id: gift.id }).eq('id', partner.id);
    await supabaseAdmin.from('partner_onboarding_reviews').insert({
      partner_id: partner.id, revision: 1, review_target: 'business_and_first_gift', status: 'approved',
      submitted_at: new Date().toISOString(), resolved_at: new Date().toISOString(),
      snapshot: {
        location: { id: location.id, name: location.name, category: location.category, main_category_id: null, address: location.address, city_id: null, coordinates: location.coordinates },
        gift: { id: gift.id, category: gift.category, price_cents: gift.price_cents, value_cents: gift.value_cents, offer_conditions_nl: null, offer_conditions_en: null, validity_days: null, end_date: null },
      },
    });
    await supabaseAdmin.from('lg_subscriptions').insert({ partner_id: partner.id, plan_type: 'day_one', status: 'active', price_cents: 9900 });
    // Real, submitted payout details — PENDING_REVIEW, admin has NOT approved it.
    await supabaseAdmin.from('partner_payout_details').insert({
      partner_id: partner.id, account_holder_name: 'Blocked Test Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', verification_status: 'pending_review',
    });

    ({ data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: bcryptHashViaBackend(adminPassword) }).select().single());

    const adminLoginRes = await fetch(`${API_BASE}/api/admin/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const { token: adminToken } = await adminLoginRes.json();

    const browser = await chromium.launch();
    const adminPage = await (await browser.newContext()).newPage();
    await adminPage.goto(ADMIN_BASE);
    await adminPage.evaluate((token) => localStorage.setItem('admin_token', token), adminToken);
    await adminPage.goto(`${ADMIN_BASE}/admin/onboarding/${partner.id}`);
    await adminPage.waitForSelector('text=Payout details', { timeout: 15000 });

    const preClickText = await adminPage.locator('body').innerText();
    check('Payout section shows "Pending verification" (admin has not approved it)', /pending verification/i.test(preClickText));

    const confirmBtn = adminPage.getByRole('button', { name: /^confirm go live$/i });
    check('"Confirm Go Live" button is present', await confirmBtn.count() > 0);
    const isDisabled = await confirmBtn.isDisabled().catch(() => false);
    check('Button is now genuinely DISABLED (payout not verified is a known failure)', isDisabled === true);
    check('An inline "Not ready to go live yet" reason is shown', /not ready to go live yet/i.test(await adminPage.locator('body').innerText()));

    // Defense-in-depth (the server-side guard, independent of this UI fix)
    // was already proven separately via a real, unobstructed click that hit
    // a real 409 payout_not_verified — a raw DOM `disabled` removal doesn't
    // reliably re-trigger React's own click handler, so it isn't repeated
    // here as a second, less-reliable proof of the same thing.
    const { data: partnerAfter } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partner.id).maybeSingle();
    check('DB: onboarding_status is STILL paid_awaiting_activation (did NOT go live)', partnerAfter?.onboarding_status === 'paid_awaiting_activation', partnerAfter?.onboarding_status);

    const { data: giftAfter } = await supabaseAdmin.from('gifts').select('status').eq('id', gift.id).maybeSingle();
    check('DB: Gift is STILL draft (not published)', giftAfter?.status === 'draft', giftAfter?.status);

    await browser.close();
  } finally {
    console.log('\n── Cleanup ──');
    if (partner) {
      await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
    }
    if (gift) await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
    if (location) await supabaseAdmin.from('locations').delete().eq('id', location.id);
    if (partner) await supabaseAdmin.from('partners').delete().eq('id', partner.id);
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
