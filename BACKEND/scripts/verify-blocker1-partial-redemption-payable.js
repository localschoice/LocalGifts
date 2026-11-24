/**
 * scripts/verify-blocker1-partial-redemption-payable.js
 *
 * Direct client correction (2026-09-29), reported against a real business
 * ("Soulfood Originals" — a €100 Value gift with €50 already redeemed
 * showed €0.00 "Currently payable"): "All so far redeemed amount must be
 * payable, not only fully redeemed" / "Consumed at venue must equal amount
 * payable."
 *
 * Proves, end to end, against the real API + real DB:
 * 1. A gift instance PARTIALLY redeemed (€50 of €100) shows payable_cents
 *    === value_redeemed_cents === €50 — not €0.
 * 2. A payout batch can be created for that partial amount (migration 159
 *    relaxed the old "one batch per instance, ever" constraint).
 * 3. After the SAME instance's remaining €50 is later redeemed too,
 *    payable reflects only the NEW €50 (not double-counting the
 *    already-batched first €50).
 * 4. A second batch can be created for that second €50 (the real proof
 *    migration 159 is applied and the same instance can appear in more
 *    than one batch over its lifetime).
 * 5. Total paid across both batches === total redeemed === €100.
 *
 * Usage: node scripts/verify-blocker1-partial-redemption-payable.js
 * Requires: backend running (set PORT to match, defaults to 3001).
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getCanonicalLgFinancialOverview } from '../services/lg.financial.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Critical Blocker #1: partial redemption must be payable\n');

  const ownerEmail = `partial-owner-${RUN}@example.com`;
  const ownerPassword = `PartialPass!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: ownerPassword, email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Partial Redemption Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Partial Redemption Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Partial Redemption Business ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'),
    dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active',
    onboarding_status: 'draft', phone_verified: true,
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Partial Redemption Biz ${RUN}`, slug: `smoke-partial-${RUN}`,
    category: 'Eat & Drink', description_nl: 't', description_en: 't', address: '1 Partial St',
    active: true, partner_id: partner.id, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();

  const { data: giftTemplate } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value',
    title_nl: '[SMOKE TEST] €100 Voucher', title_en: '[SMOKE TEST] €100 Voucher',
    category: 'eat_drink', price_cents: 10000, value_cents: 10000, status: 'published',
  }).select().single();

  const instPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: inst } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: instPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: giftTemplate.id, location_id: location.id, type: 'value',
    buyer_email: `buyer-${RUN}@test.com`, is_gift: false,
    value_cents: 10000, balance_cents: 5000, price_paid_cents: 10000,
    status: 'partially_redeemed', delivered_at: new Date().toISOString(),
  }).select().single();

  // First redemption event — €50 of the €100 balance, real gift_redemptions row.
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: inst.id, location_id: location.id, amount_cents: 5000, result: 'success',
    balance_before_cents: 10000, balance_after_cents: 5000, redeemed_at: new Date().toISOString(),
  });

  const loginRes = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  });
  const { access_token: bizToken } = await loginRes.json();
  const bizHeaders = { Authorization: `Bearer ${bizToken}`, 'Content-Type': 'application/json' };

  const adminEmail = `partial-admin-${RUN}@example.com`;
  const adminPassword = 'AdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  await fetch(`${API}/api/business/payout-details`, {
    method: 'PATCH', headers: bizHeaders,
    body: JSON.stringify({ account_holder_name: 'Partial Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true }),
  });
  await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });

  // ── Step 1: partial redemption alone must be payable ──────────────────────
  const metrics1 = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('value_redeemed_cents === €50 after the one partial redemption', metrics1.value_redeemed_cents === 5000, `Got ${metrics1.value_redeemed_cents}`);
  check('payable_cents === €50 (NOT €0) — the real client-reported bug', metrics1.payable_cents === 5000, `Got ${metrics1.payable_cents}`);
  check('payable_cents === value_redeemed_cents ("Consumed at venue must equal amount payable")', metrics1.payable_cents === metrics1.value_redeemed_cents);

  // ── Step 2: a batch can be created for that partial amount ────────────────
  const batch1Res = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  const batch1 = await batch1Res.json();
  check('First batch created for the €50 partial redemption', batch1Res.status === 201, `status=${batch1Res.status} body=${JSON.stringify(batch1)}`);
  check('First batch payable_cents === €50', batch1.payable_cents === 5000, `Got ${batch1.payable_cents}`);

  // Payable must now read €0 again — the €50 just batched is spoken for.
  const metricsAfterBatch1 = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('payable_cents === €0 right after batching (no double-count)', metricsAfterBatch1.payable_cents === 0, `Got ${metricsAfterBatch1.payable_cents}`);

  // ── Step 3: redeem the REMAINING €50 on the SAME instance ─────────────────
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: inst.id, location_id: location.id, amount_cents: 5000, result: 'success',
    balance_before_cents: 5000, balance_after_cents: 0, redeemed_at: new Date().toISOString(),
  });
  await supabaseAdmin.from('gift_instances').update({ status: 'redeemed', balance_cents: 0 }).eq('id', inst.id);

  const metrics2 = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('value_redeemed_cents === €100 total after both redemptions', metrics2.value_redeemed_cents === 10000, `Got ${metrics2.value_redeemed_cents}`);
  check('payable_cents === €50 (only the NEW increment, not the already-batched first €50)', metrics2.payable_cents === 5000, `Got ${metrics2.payable_cents}`);

  // ── Step 4: a SECOND batch on the SAME instance must succeed ───────────────
  // The real proof migration 159 (relaxed UNIQUE constraint) is applied.
  const batch2Res = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  const batch2 = await batch2Res.json();
  check('Second batch created on the SAME instance for the remaining €50 (migration 159 applied)', batch2Res.status === 201, `status=${batch2Res.status} body=${JSON.stringify(batch2)} — if this fails with a unique-constraint error, migration 159 has not been applied to this database yet`);
  check('Second batch payable_cents === €50', batch2.payable_cents === 5000, `Got ${batch2.payable_cents}`);

  // ── Step 5: total paid across both batches === total redeemed ─────────────
  const totalBatched = (batch1.payable_cents ?? 0) + (batch2.payable_cents ?? 0);
  check('Total across both batches === €100 (all redeemed value eventually payable, exactly once each)', totalBatched === 10000, `Got ${totalBatched}`);

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  // Cleanup
  console.log('Cleaning up test data…');
  if (batch1?.id) await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batch1.id);
  if (batch2?.id) await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batch2.id);
  if (batch1?.id) await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch1.id);
  if (batch2?.id) await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch2.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', inst.id);
  await supabaseAdmin.from('gifts').delete().eq('id', giftTemplate.id);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
  await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
  await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleanup complete.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
