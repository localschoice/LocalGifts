/**
 * scripts/verify-point26-redemption-state-consistency.js
 *
 * Pre-launch 50-point check #26 — "Redemption state consistency": after
 * redemption, are Gift status and remaining balance immediately and
 * consistently updated for User, Business and Admin?
 *
 * Real end-to-end: one real partial redemption, then fetches the SAME
 * gift_instances row through all three real, independent read paths —
 * customer (GET /api/lg/me/gifts/:id), business (GET .../lg/sales/:id),
 * admin (GET /api/admin/lg/instances/:id) — and confirms all three report
 * the identical, correct post-redemption status/balance with no caching
 * layer anywhere serving stale data.
 *
 * Usage: node scripts/verify-point26-redemption-state-consistency.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #26 — Redemption state consistency (User / Business / Admin)\n');

  // ── Real business + a real customer account owning this gift ────────────
  const customerEmail = `point26-customer-${RUN}@example.com`;
  const password = 'TestPass123!';
  const { data: customerAuth } = await supabaseAdmin.auth.admin.createUser({ email: customerEmail, password, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Point26 Customer' } });
  await supabaseAdmin.from('profiles').insert({ id: customerAuth.user.id, name: '[SMOKE TEST] Point26 Customer', email: customerEmail, locale: 'en' });

  const ownerEmail = `point26-owner-${RUN}@example.com`;
  const { data: ownerAuthUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Point26 Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuthUser.user.id, name: '[SMOKE TEST] Point26 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuthUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point26 Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuthUser.user.id, active: true, status: 'active', onboarding_status: 'live',
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point26 Biz ${RUN}`, slug: `smoke-point26-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point26 St', active: true, partner_id: partner.id,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point26 Gift', title_en: '[SMOKE TEST] Point26 Gift',
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, validity_days: 365, status: 'published',
  }).select().single();

  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: nanoid(12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerEmail, buyer_name: '[SMOKE TEST] Point26 Customer', buyer_profile_id: customerAuth.user.id,
    is_gift: false, delivery_mode: 'now', delivered_at: new Date().toISOString(),
    value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000, status: 'delivered',
    expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
  }).select().single();

  // ── The real redemption ──────────────────────────────────────────────────
  console.log('── A real partial redemption (€20 of €50) ──');
  const redeemResult = await redeemGiftInstance({ gift_id_public: instance.gift_id_public, amount_cents: 2000, locationId: location.id, device: 'test', actor: null });
  check('Redemption succeeds', redeemResult.result === 'success', JSON.stringify(redeemResult));
  const EXPECTED_STATUS = 'partially_redeemed';
  const EXPECTED_BALANCE = 3000;

  // ── User (customer) view ────────────────────────────────────────────────
  console.log('\n── User: GET /api/lg/me/gifts/:instanceId ──');
  const { data: customerSession } = await supabaseAnon.auth.signInWithPassword({ email: customerEmail, password });
  const customerAuthHeader = { Authorization: `Bearer ${customerSession.session.access_token}` };
  const userRes = await fetch(`${API}/api/lg/me/gifts/${instance.id}`, { headers: customerAuthHeader });
  const userView = await userRes.json();
  check('User sees the correct, updated status', userView.status === EXPECTED_STATUS, JSON.stringify({ status: userView.status }));
  check('User sees the correct, updated balance', userView.balance_cents === EXPECTED_BALANCE, JSON.stringify({ balance_cents: userView.balance_cents }));

  // ── Business view ───────────────────────────────────────────────────────
  console.log('\n── Business: GET .../lg/sales/:instanceId ──');
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  const ownerAuthHeader = { Authorization: `Bearer ${ownerSession.session.access_token}` };
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true });
  const businessRes = await fetch(`${API}/api/business/locations/${location.id}/lg/sales/${instance.id}`, { headers: ownerAuthHeader });
  const businessView = await businessRes.json();
  check('Business sees the correct, updated status', businessView.status === EXPECTED_STATUS, JSON.stringify({ status: businessView.status }));
  check('Business sees the correct, updated balance', businessView.balance_cents === EXPECTED_BALANCE, JSON.stringify({ balance_cents: businessView.balance_cents }));
  check('Business sees the real redemption in its own history (gift_redemptions)', Array.isArray(businessView.redemptions) && businessView.redemptions.some((r) => r.amount_cents === 2000 && r.result === 'success'), JSON.stringify(businessView.redemptions));

  // ── Admin view ───────────────────────────────────────────────────────────
  console.log('\n── Admin: GET /api/admin/lg/instances/:id ──');
  const adminEmail = `point26-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await adminLoginRes.json();
  const adminRes = await fetch(`${API}/api/admin/lg/instances/${instance.id}`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const adminView = await adminRes.json();
  check('Admin sees the correct, updated status', adminView.status === EXPECTED_STATUS, JSON.stringify({ status: adminView.status }));
  check('Admin sees the correct, updated balance', adminView.balance_cents === EXPECTED_BALANCE, JSON.stringify({ balance_cents: adminView.balance_cents }));

  // ── The decisive cross-check: all three reported the SAME values ────────
  console.log('\n── Cross-check: all three parties report IDENTICAL state ──');
  check('User/Business/Admin all report the identical status', userView.status === businessView.status && businessView.status === adminView.status, JSON.stringify({ user: userView.status, business: businessView.status, admin: adminView.status }));
  check('User/Business/Admin all report the identical balance', userView.balance_cents === businessView.balance_cents && businessView.balance_cents === adminView.balance_cents, JSON.stringify({ user: userView.balance_cents, business: businessView.balance_cents, admin: adminView.balance_cents }));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', ownerAuthUser.user.id);
    await supabaseAdmin.from('profiles').delete().eq('id', ownerAuthUser.user.id);
    await supabaseAdmin.auth.admin.deleteUser(ownerAuthUser.user.id);
  }
  await supabaseAdmin.from('profiles').delete().eq('id', customerAuth.user.id);
  await supabaseAdmin.auth.admin.deleteUser(customerAuth.user.id);
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  if (adminDelErr) console.log(`  (admin account still referenced: ${adminDelErr.message} — left in place)`);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
