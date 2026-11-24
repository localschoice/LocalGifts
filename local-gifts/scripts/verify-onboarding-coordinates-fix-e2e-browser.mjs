/**
 * scripts/verify-onboarding-coordinates-fix-e2e-browser.mjs
 *
 * Direct user report, live on their real "Tofa-2" business:
 *   1. "Approved data still matches current data — main_category_id" was a
 *      false positive (fixed in admin.onboardingReviews.service.js —
 *      verified separately, directly against the DB).
 *   2. "Location has valid coordinates" fails, and the business can't fix
 *      it themselves (material-field lock) since coordinates were never
 *      required at signup. New admin "Fix coordinates" control
 *      (GiveReGeocodePicker, reused from Give Admin) closes this.
 *
 * This test uses a fresh fixture (not the real Tofa-2 row) to avoid ever
 * touching real production/test data directly, but reproduces the EXACT
 * same real gap: coordinates null, business approved, admin fixes it here.
 *
 * Usage: node scripts/verify-onboarding-coordinates-fix-e2e-browser.mjs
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
  console.log('\n🧪 Admin "Fix coordinates" control — real browser verification\n');

  const suffix = Date.now().toString().slice(-6);
  const adminEmail = `coords-fix-admin-${suffix}@example.com`;
  const adminPassword = `AdminPass123!${suffix}`;

  let authUser, partner, location, gift, adminUserRow;

  try {
    console.log('── Setup: approved_awaiting_payment, real location, NO coordinates (exactly the reported gap) ──');
    ({ data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: `coords-fix-${suffix}@example.com`, password: 'Test1234!', email_confirm: true }));
    await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email: `coords-fix-${suffix}@example.com`, name: '[SMOKE TEST] Coords Fix Owner' });
    await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

    ({ data: partner } = await supabaseAdmin.from('partners').insert({
      name: `[SMOKE TEST] Coords Fix Biz ${suffix}`, email: `coords-fix-${suffix}@example.com`, profile_id: authUser.user.id,
      referral_code: `REF-CF-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'approved_awaiting_payment', phone_verified: true, active: true,
    }).select('*').single());
    ({ data: location } = await supabaseAdmin.from('locations').insert({
      name: `[SMOKE TEST] Coords Fix Loc ${suffix}`, slug: `smoke-coords-fix-${suffix}`, category: 'Eat & Drink',
      description_nl: 't', description_en: 't', address: 'Dam Square, Amsterdam', partner_id: partner.id, active: true,
      scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false, coordinates: null,
    }).select('*').single());
    ({ data: gift } = await supabaseAdmin.from('gifts').insert({
      location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Coords Fix Gift', title_en: '[SMOKE TEST] Coords Fix Gift',
      category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'draft',
    }).select('*').single());
    await supabaseAdmin.from('partners').update({ onboarding_gift_id: gift.id }).eq('id', partner.id);
    await supabaseAdmin.from('partner_onboarding_reviews').insert({
      partner_id: partner.id, revision: 1, review_target: 'business_and_first_gift', status: 'approved',
      submitted_at: new Date().toISOString(), resolved_at: new Date().toISOString(),
      snapshot: {
        location: { id: location.id, name: location.name, category: location.category, main_category_id: null, address: location.address, city_id: null, coordinates: null },
        gift: { id: gift.id, category: gift.category, price_cents: gift.price_cents, value_cents: gift.value_cents, offer_conditions_nl: null, offer_conditions_en: null, validity_days: null, end_date: null },
      },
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
    await adminPage.waitForSelector('text=Location coordinates', { timeout: 15000 });

    const preText = await adminPage.locator('body').innerText();
    check('Admin sees "No valid coordinates" warning', /no valid coordinates/i.test(preText));

    await adminPage.getByRole('button', { name: /^fix$/i }).click();
    await adminPage.waitForSelector('input[placeholder="Search for an address…"]', { timeout: 10000 });

    // Click directly on the map instead of relying on live Nominatim search
    // (network-dependent, slower, and not the point of this test) — the
    // picker's own ClickHandler sets `picked` from any map click.
    const mapEl = adminPage.locator('.leaflet-container');
    await mapEl.waitFor({ timeout: 10000 });
    await adminPage.waitForTimeout(1500); // let Leaflet finish initializing/attaching its own event handlers

    const saveBtn = adminPage.getByRole('button', { name: /save corrected location/i });
    await saveBtn.waitFor({ timeout: 5000 });

    // Retry the click a few times — Leaflet's own click handler needs the
    // map fully initialized, and a single click landing a beat too early
    // (tiles still loading) can be silently swallowed. A locator-relative
    // click (not raw global mouse coordinates) is what reliably reaches
    // Leaflet's own internal event listener here.
    for (let attempt = 0; attempt < 5; attempt++) {
      if (await saveBtn.isEnabled()) break;
      await mapEl.click({ position: { x: 400 + attempt, y: 100 + attempt } });
      await adminPage.waitForTimeout(500);
    }
    check('"Save corrected location" is enabled after picking a point', await saveBtn.isEnabled());

    const [updateResponse] = await Promise.all([
      adminPage.waitForResponse((res) => res.url().includes(`/api/admin/locations/${location.id}`) && res.request().method() === 'PUT', { timeout: 15000 }),
      saveBtn.click(),
    ]);
    check('Real PUT to /api/admin/locations/:id succeeds (200)', updateResponse.status() === 200, `status=${updateResponse.status()}`);

    await adminPage.getByText(/valid coordinates \(/i).waitFor({ timeout: 15000 });
    const postText = await adminPage.locator('body').innerText();
    check('Admin now sees "Valid coordinates" confirmation', /valid coordinates \(/i.test(postText));

    const { data: locationAfter } = await supabaseAdmin.from('locations').select('coordinates').eq('id', location.id).maybeSingle();
    check('DB: location now has real, finite coordinates', Number.isFinite(locationAfter?.coordinates?.lat) && Number.isFinite(locationAfter?.coordinates?.lng), JSON.stringify(locationAfter?.coordinates));

    await browser.close();
  } finally {
    console.log('\n── Cleanup ──');
    if (partner) await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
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
