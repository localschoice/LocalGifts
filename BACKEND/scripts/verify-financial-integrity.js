/**
 * scripts/verify-financial-integrity.js
 *
 * Verification suite for Critical Blocker #1:
 * "Financial data must be 100% reliable — Admin & Business must always match"
 *
 * Verifies the entire lifecycle:
 * Payment → Gift balance → Redemption(s) → Payable → Payout
 *
 * Tests:
 * 1. Initial purchases (Payments received)
 * 2. Partial redemptions on Value gift
 * 3. Offer gift redemption (ensuring Offer value is properly counted in Value redeemed)
 * 4. Completion of redemptions moving to Payable
 * 5. Payout batch creation (in-flight pending payout)
 * 6. Payout batch marked paid (Payouts completed)
 * 7. Refund handling (correct deduction from payments received and inclusion in refunded total)
 * 8. At every single step, asserts Admin and Business endpoints return 100% identical numbers!
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';
import { executeRefund } from '../services/lg.refund.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;

function check(label, cond, extra) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${label}`);
  } else {
    fail++;
    console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

async function main() {
  console.log('\n🧪 Testing Critical Blocker #1: Financial Integrity & Admin/Business Alignment\n');

  // 1. Setup Test Partner, Location, Admin
  const ownerEmail = `fin-test-owner-${RUN}@example.com`;
  const ownerPassword = `FinPass!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail,
    password: ownerPassword,
    email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Fin Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Fin Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Fin Partner ${RUN}`,
    email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'),
    dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id,
    active: true,
    status: 'active',
    onboarding_status: 'draft',
    phone_verified: true,
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Fin Biz ${RUN}`,
    slug: `smoke-fin-${RUN}`,
    category: 'Eat & Drink',
    description_nl: 't',
    description_en: 't',
    address: '1 Fin St',
    active: true,
    partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false,
    book_active: false,
  }).select().single();

  // Create Value gift template (€100) and Offer gift template (€30)
  const { data: valueGiftTemplate } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id,
    type: 'value',
    title_nl: '[SMOKE TEST] 100 EUR Voucher',
    title_en: '[SMOKE TEST] 100 EUR Voucher',
    category: 'eat_drink',
    price_cents: 10000,
    value_cents: 10000,
    status: 'published',
  }).select().single();

  const { data: offerGiftTemplate } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id,
    type: 'offer',
    title_nl: '[SMOKE TEST] 3-Course Dinner',
    title_en: '[SMOKE TEST] 3-Course Dinner',
    category: 'eat_drink',
    price_cents: 3000,
    value_cents: 3000,
    status: 'published',
  }).select().single();

  // Auth tokens
  const loginRes = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  });
  const { access_token: bizToken } = await loginRes.json();
  const bizHeaders = { Authorization: `Bearer ${bizToken}`, 'Content-Type': 'application/json' };

  const adminEmail = `fin-admin-${RUN}@example.com`;
  const adminPassword = 'AdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  // Set up verified bank details
  await fetch(`${API}/api/business/payout-details`, {
    method: 'PATCH',
    headers: bizHeaders,
    body: JSON.stringify({ account_holder_name: 'Fin Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true }),
  });
  await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });

  // Helper to fetch both Admin and Business overviews and assert equality
  async function verifyMatch(stepName, expected) {
    const adminRes = await fetch(`${API}/api/admin/lg/financial-overview?location_id=${location.id}`, { headers: adminHeaders });
    const bizRes = await fetch(`${API}/api/business/locations/${location.id}/lg/dashboard`, { headers: bizHeaders });
    const salesRes = await fetch(`${API}/api/business/locations/${location.id}/lg/sales`, { headers: bizHeaders });

    const adminData = await adminRes.json();
    const bizData = await bizRes.json();
    const salesData = await salesRes.json();

    console.log(`\n── Step: ${stepName} ──`);
    console.log(`  Admin figures:    Payments: €${(adminData.payments_received_cents/100).toFixed(2)}, Redeemed: €${(adminData.value_redeemed_cents/100).toFixed(2)}, Payable: €${(adminData.payable_cents/100).toFixed(2)}, Payouts: €${(adminData.payouts_completed_cents/100).toFixed(2)}`);
    console.log(`  Business figures: Payments: €${(bizData.payments_received_cents/100).toFixed(2)}, Redeemed: €${(bizData.value_redeemed_cents/100).toFixed(2)}, Payable: €${(bizData.payable_cents/100).toFixed(2)}, Payouts: €${(bizData.payouts_completed_cents/100).toFixed(2)}`);

    // 1. Check Admin matches Business Dashboard
    check(`[${stepName}] Admin & Business payments_received_cents match`, adminData.payments_received_cents === bizData.payments_received_cents);
    check(`[${stepName}] Admin & Business value_redeemed_cents match`, adminData.value_redeemed_cents === bizData.value_redeemed_cents);
    check(`[${stepName}] Admin & Business payable_cents match`, adminData.payable_cents === bizData.payable_cents);
    check(`[${stepName}] Admin & Business payouts_completed_cents match`, adminData.payouts_completed_cents === bizData.payouts_completed_cents);

    // 2. Check Business Sales summary matches Business Dashboard
    check(`[${stepName}] Sales summary payments_received_cents matches Dashboard`, salesData.summary?.payments_received_cents === bizData.payments_received_cents);
    check(`[${stepName}] Sales summary value_redeemed_cents matches Dashboard`, salesData.summary?.value_redeemed_cents === bizData.value_redeemed_cents);

    // 3. Check against expected figures
    if (expected) {
      if (expected.payments_received_cents !== undefined) {
        check(`[${stepName}] payments_received_cents equals expected €${expected.payments_received_cents/100}`, bizData.payments_received_cents === expected.payments_received_cents, `Got ${bizData.payments_received_cents}`);
      }
      if (expected.value_redeemed_cents !== undefined) {
        check(`[${stepName}] value_redeemed_cents equals expected €${expected.value_redeemed_cents/100}`, bizData.value_redeemed_cents === expected.value_redeemed_cents, `Got ${bizData.value_redeemed_cents}`);
      }
      if (expected.payable_cents !== undefined) {
        check(`[${stepName}] payable_cents equals expected €${expected.payable_cents/100}`, bizData.payable_cents === expected.payable_cents, `Got ${bizData.payable_cents}`);
      }
      if (expected.payouts_completed_cents !== undefined) {
        check(`[${stepName}] payouts_completed_cents equals expected €${expected.payouts_completed_cents/100}`, bizData.payouts_completed_cents === expected.payouts_completed_cents, `Got ${bizData.payouts_completed_cents}`);
      }
    }
  }

  // ── Step 1: Initial Purchases ──
  const inst1Public = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: inst1 } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: inst1Public, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: valueGiftTemplate.id, location_id: location.id, type: 'value',
    buyer_email: `buyer1-${RUN}@test.com`, is_gift: false,
    value_cents: 10000, balance_cents: 10000, price_paid_cents: 10000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  const inst2Public = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: inst2 } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: inst2Public, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: offerGiftTemplate.id, location_id: location.id, type: 'offer',
    buyer_email: `buyer2-${RUN}@test.com`, is_gift: false,
    value_cents: 3000, balance_cents: null, price_paid_cents: 3000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  await verifyMatch('After Initial Purchases (€100 Value + €30 Offer)', {
    payments_received_cents: 13000,
    value_redeemed_cents: 0,
    payable_cents: 0,
    payouts_completed_cents: 0,
  });

  // ── Step 2: Partial Redemption on Value Gift (€40 out of €100) ──
  await redeemGiftInstance({
    gift_id_public: inst1Public,
    amount_cents: 4000,
    locationId: location.id,
    actor: { partnerId: partner.id, actorId: authUser.user.id, actorType: 'business_owner' },
  });

  await verifyMatch('After Partial Redemption (€40 redeemed on €100 Value)', {
    payments_received_cents: 13000,
    value_redeemed_cents: 4000,
    payable_cents: 0, // Value gift not fully redeemed yet
    payouts_completed_cents: 0,
  });

  // ── Step 3: Full Redemption of Offer Gift (€30) ──
  await redeemGiftInstance({
    gift_id_public: inst2Public,
    amount_cents: null,
    locationId: location.id,
    actor: { partnerId: partner.id, actorId: authUser.user.id, actorType: 'business_owner' },
  });

  await verifyMatch('After Offer Gift Full Redemption (€30 Offer redeemed)', {
    payments_received_cents: 13000,
    value_redeemed_cents: 7000, // €40 + €30
    payable_cents: 3000,        // Offer gift is fully redeemed → now payable!
    payouts_completed_cents: 0,
  });

  // ── Step 4: Second Partial Redemption on Value Gift (€60 remaining → now fully redeemed) ──
  await redeemGiftInstance({
    gift_id_public: inst1Public,
    amount_cents: 6000,
    locationId: location.id,
    actor: { partnerId: partner.id, actorId: authUser.user.id, actorType: 'business_owner' },
  });

  await verifyMatch('After Value Gift Completed (€60 remaining redeemed)', {
    payments_received_cents: 13000,
    value_redeemed_cents: 13000, // €40 + €30 + €60 = €130
    payable_cents: 13000,        // Both fully redeemed → €30 + €100 = €130 payable!
    payouts_completed_cents: 0,
  });

  // ── Step 5: Admin Creates Payout Batch ──
  const createBatchRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, {
    method: 'POST',
    headers: adminHeaders,
  });
  const batch = await createBatchRes.json();
  check('Batch creation succeeded', createBatchRes.status === 201 && batch.payable_cents === 13000);

  await verifyMatch('After Payout Batch Created (Pending Batch)', {
    payments_received_cents: 13000,
    value_redeemed_cents: 13000,
    payable_cents: 0,            // Locked into pending batch → 0 unbatched payable
    payouts_completed_cents: 0,  // Batch pending, not yet paid!
  });

  // ── Step 6: Admin Marks Batch as Paid ──
  const markPaidRes = await fetch(`${API}/api/admin/lg-payouts/batches/${batch.id}/mark-paid`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ reference: '[SMOKE TEST] Payout Paid Ref 1234' }),
  });
  check('Mark batch paid succeeded', markPaidRes.status === 200);

  await verifyMatch('After Payout Batch Marked Paid', {
    payments_received_cents: 13000,
    value_redeemed_cents: 13000,
    payable_cents: 0,
    payouts_completed_cents: 13000, // Now physically transferred!
  });

  // ── Step 7: Purchase & Refund a Third Gift (€25) ──
  const { data: payment3 } = await supabaseAdmin.from('payments').insert({
    mollie_payment_id: `tr_smoke_fin_${RUN}`,
    product: 'lg_gift',
    customer_email: `buyer3-${RUN}@test.com`,
    customer_name: 'Smoke Buyer 3',
    pass_type: 'lg_gift',
    terms_accepted_at: new Date().toISOString(),
    amount_cents: 2500,
    original_amount: 25,
    discount_amount: 0,
    status: 'paid',
    processed_at: new Date().toISOString(),
    paid_at: new Date().toISOString(),
  }).select().single();

  const inst3Public = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: inst3 } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: inst3Public,
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: valueGiftTemplate.id,
    location_id: location.id,
    type: 'value',
    payment_id: payment3.id,
    buyer_email: `buyer3-${RUN}@test.com`,
    is_gift: false,
    value_cents: 2500,
    balance_cents: 2500,
    price_paid_cents: 2500,
    status: 'delivered',
    delivered_at: new Date().toISOString(),
  }).select().single();

  // Mock mollie refund
  const mollieClient = (await import('../lib/mollie.js')).default;
  const originalRefund = mollieClient.paymentRefunds?.create;
  mollieClient.paymentRefunds.create = async () => ({ id: `re_mock_${RUN}`, status: 'refunded' });

  await executeRefund(inst3.id, { reason: 'Customer requested cancellation' });

  if (originalRefund) mollieClient.paymentRefunds.create = originalRefund;

  await verifyMatch('After Gift 3 Purchased and Refunded', {
    payments_received_cents: 13000, // Refunded €25 is excluded from active payments received!
    value_redeemed_cents: 13000,
    payable_cents: 0,
    payouts_completed_cents: 13000,
  });

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  // Cleanup
  console.log('Cleaning up test data…');
  await supabaseAdmin.from('gift_redemptions').delete().in('gift_instance_id', [inst1.id, inst2.id, inst3.id]);
  await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batch.id);
  await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch.id);
  await supabaseAdmin.from('gift_instances').delete().in('id', [inst1.id, inst2.id, inst3.id]);
  await supabaseAdmin.from('payments').delete().eq('id', payment3.id);
  await supabaseAdmin.from('gifts').delete().in('id', [valueGiftTemplate.id, offerGiftTemplate.id]);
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
  console.error('\n❌ Test crashed with error:', err);
  process.exit(1);
});
