/**
 * scripts/verify-point15-value-gift-structure.js
 *
 * Pre-launch 50-point check #15 — "Value Gift structure": are Value Gift
 * amounts restricted to the intended fixed values while selling price
 * remains separately adjustable?
 *
 * Real end-to-end check against the live dev backend. Confirms:
 *   1. An arbitrary (non-tier) value_cents is REJECTED on create.
 *   2. Each of the 4 real fixed denominations IS accepted.
 *   3. Selling price (price_cents) is genuinely independent — a €50
 *      voucher can be sold at €45, a price different from any tier.
 *   4. An arbitrary value_cents is also REJECTED on UPDATE (not just
 *      create) — the real gap found live let a direct PATCH bypass this
 *      the same way a direct POST did.
 *   5. The separate Give Admin gift-editor path (PATCH /api/admin/give/
 *      gifts/:id) enforces the SAME rule — it calls updateGift directly,
 *      bypassing business.lg.controller.js's own validation entirely, so
 *      this confirms the service-layer fix (not just the controller one)
 *      actually closes the gap for every caller.
 *
 * Usage: node scripts/verify-point15-value-gift-structure.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const API = 'http://localhost:3001';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #15 — Value Gift structure\n');

  const ownerEmail = `point15-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Point15 Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Point15 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point15 Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active', onboarding_status: 'live',
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point15 Biz ${RUN}`, slug: `smoke-point15-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point15 St', active: true, partner_id: partner.id,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true });
  const oneYearOut = new Date(); oneYearOut.setFullYear(oneYearOut.getFullYear() + 1);
  await supabaseAdmin.from('lg_subscriptions').insert({ partner_id: partner.id, status: 'active', plan_type: 'day_one', price_cents: 9900, current_period_end: oneYearOut.toISOString() });
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session.access_token}` };

  const giftBase = { title_nl: '[SMOKE TEST] Point15 Gift', title_en: '[SMOKE TEST] Point15 Gift', category: 'eat_drink', type: 'value' };

  // ── 1. Arbitrary value rejected on CREATE ────────────────────────────
  console.log('── 1. Arbitrary (non-tier) value_cents rejected on create ──');
  const badRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST', headers: ownerAuth, body: JSON.stringify({ ...giftBase, value_cents: 3742, price_cents: 3000 }),
  });
  const badBody = await badRes.json();
  check('POST with value_cents=3742 (not a real denomination) is rejected (400)', badRes.status === 400, JSON.stringify(badBody));

  // ── 2. Each real tier IS accepted, with an independently different price ──
  console.log('\n── 2. Each real fixed denomination is accepted, price stays independent ──');
  const tiers = [1000, 2500, 5000, 10000];
  let createdGiftId = null;
  for (const tier of tiers) {
    const sellingPrice = tier - 500; // deliberately different from the tier itself
    const res = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts`, {
      method: 'POST', headers: ownerAuth, body: JSON.stringify({ ...giftBase, value_cents: tier, price_cents: sellingPrice }),
    });
    const body = await res.json();
    check(`value_cents=${tier} is accepted (201), price_cents=${sellingPrice} stays independent (not forced to match value)`,
      res.status === 201 && body.value_cents === tier && body.price_cents === sellingPrice, JSON.stringify(body));
    if (tier === 5000) createdGiftId = body.id;
  }

  // ── 3. Arbitrary value rejected on UPDATE too ────────────────────────
  console.log('\n── 3. Arbitrary value_cents rejected on UPDATE (not just create) ──');
  const badUpdateRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts/${createdGiftId}`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ value_cents: 6666 }),
  });
  const badUpdateBody = await badUpdateRes.json();
  check('PATCH with value_cents=6666 (not a real denomination) is rejected (400)', badUpdateRes.status === 400, JSON.stringify(badUpdateBody));

  const { data: unchangedGift } = await supabaseAdmin.from('gifts').select('value_cents').eq('id', createdGiftId).maybeSingle();
  check('DB confirms value_cents was NOT changed by the rejected update', unchangedGift?.value_cents === 5000, JSON.stringify(unchangedGift));

  // ── 3b. Resaving an EXISTING off-tier legacy value UNCHANGED must NOT be blocked ──
  console.log('\n── 3b. Resaving an off-tier legacy value unchanged (e.g. editing an unrelated field) is allowed ──');
  // Insert a legacy-shaped off-tier gift directly (simulating real
  // pre-existing catalog content from before this rule existed — confirmed
  // live that 24 such rows actually exist, e.g. a real "€40 FitZone Credit").
  const { data: legacyGift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Legacy off-tier', title_en: '[SMOKE TEST] Legacy off-tier',
    category: 'eat_drink', price_cents: 3500, value_cents: 4000, status: 'draft',
  }).select().single();
  const resaveRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts/${legacyGift.id}`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ value_cents: 4000, description_en: 'Updated description only' }),
  });
  const resaveBody = await resaveRes.json();
  check('PATCH resubmitting the SAME off-tier value_cents (4000) alongside an unrelated field change succeeds (200), not rejected',
    resaveRes.status === 200, JSON.stringify(resaveBody));
  check('The unrelated field (description) actually saved', resaveBody?.description_en === 'Updated description only', JSON.stringify(resaveBody));

  const changeAwayRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts/${legacyGift.id}`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ value_cents: 4001 }),
  });
  check('...but attempting to CHANGE that same legacy gift to a DIFFERENT invalid value is still rejected (400)', changeAwayRes.status === 400, await changeAwayRes.text());

  // ── 4. The separate admin Give-gift editor path enforces the SAME rule ──
  console.log('\n── 4. Admin Give-gift editor (separate code path, calls updateGift directly) also enforces it ──');
  const adminEmail = `point15-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await adminLoginRes.json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };

  const adminBadRes = await fetch(`${API}/api/admin/give/gifts/${createdGiftId}`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ value_cents: 4321 }) });
  const adminBadBody = await adminBadRes.json();
  check('PATCH /api/admin/give/gifts/:id with an arbitrary value_cents is ALSO rejected (400) — confirms the service-layer fix, not just the business controller', adminBadRes.status === 400, JSON.stringify(adminBadBody));

  const adminGoodRes = await fetch(`${API}/api/admin/give/gifts/${createdGiftId}`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ value_cents: 10000 }) });
  check('...but a real tier value IS accepted through that same admin path (200)', adminGoodRes.status === 200, await adminGoodRes.text());

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partner.id);
  const { data: gifts } = await supabaseAdmin.from('gifts').select('id').eq('location_id', location.id);
  for (const g of gifts ?? []) await supabaseAdmin.from('gifts').delete().eq('id', g.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
    await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
    await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
