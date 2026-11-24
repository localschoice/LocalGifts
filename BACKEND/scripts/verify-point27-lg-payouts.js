/**
 * scripts/verify-point27-lg-payouts.js
 *
 * Pre-launch 50-point check #27, "Complete money flow" — real fix
 * verification. Confirms the new LG payout system end-to-end: a real
 * business, a real redeemed Gift (qualifying) + a real unredeemed one
 * (not qualifying), bank details, admin verification, batch creation,
 * mark-paid, and the business-facing summary/history/unredeemed views.
 *
 * Usage: node scripts/verify-point27-lg-payouts.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #27 — Complete money flow (LG payouts)\n');

  const ownerEmail = `point27-owner-${RUN}@example.com`;
  const ownerPassword = `SmokeTest!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: ownerPassword, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Point27 Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Point27 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point27 Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point27 Biz ${RUN}`, slug: `smoke-point27-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point27 St', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point27 Gift', title_en: '[SMOKE TEST] Point27 Gift',
    category: 'eat_drink', price_cents: 4000, value_cents: 4000, status: 'published',
  }).select().single();

  // Instance A — will be fully redeemed → qualifies for payout.
  const giftIdPublicA = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instanceA } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublicA, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+point27a-${RUN}@resend.dev`, is_gift: false,
    value_cents: 4000, balance_cents: 4000, price_paid_cents: 4000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();
  await redeemGiftInstance({ gift_id_public: giftIdPublicA, amount_cents: 4000, locationId: location.id, actor: { partnerId: null, actorId: null, actorType: 'business_owner' } });

  // Instance B — delivered but never redeemed → should NOT qualify, should show in "unredeemed".
  const giftIdPublicB = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instanceB } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublicB, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+point27b-${RUN}@resend.dev`, is_gift: false,
    value_cents: 3000, balance_cents: 3000, price_paid_cents: 3000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  console.log('── 1. Business self-signup for LG payouts (shared bank details) ──');
  const loginRes = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ownerEmail, password: ownerPassword }) });
  const { access_token: token } = await loginRes.json();
  const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const bankRes = await fetch(`${API}/api/business/payout-details`, {
    method: 'PATCH', headers: authHeaders,
    body: JSON.stringify({ account_holder_name: '[SMOKE TEST] Point27 Owner', iban: 'NL91ABNA0417164300', bank_name: '[SMOKE TEST] Test Bank', agree_to_terms: true }),
  });
  check('Business can submit real bank details (shared endpoint)', bankRes.status === 200, JSON.stringify(await bankRes.clone().json()));

  console.log('\n── 2. Business-facing LG payout summary correctly counts only the redeemed instance ──');
  const summaryRes = await fetch(`${API}/api/business/lg-payouts/summary`, { headers: authHeaders });
  const summaryBody = await summaryRes.json();
  check('LG payout summary request succeeds', summaryRes.status === 200, JSON.stringify(summaryBody));
  check('[CORE] payable_cents reflects ONLY the redeemed instance (€40.00), NOT the unredeemed one', summaryBody.payable_cents === 4000, JSON.stringify(summaryBody));
  check('gift_count is exactly 1', summaryBody.gift_count === 1, summaryBody.gift_count);

  console.log('\n── 3. "Unredeemed" endpoint shows the real reason instance B is excluded ──');
  const unredeemedRes = await fetch(`${API}/api/business/lg-payouts/unredeemed`, { headers: authHeaders });
  const unredeemedBody = await unredeemedRes.json();
  check('[CORE] Instance B (delivered, not redeemed) appears in the unredeemed list', unredeemedBody.some((i) => i.id === instanceB.id), JSON.stringify(unredeemedBody));
  check('Instance A (fully redeemed) does NOT appear in the unredeemed list', !unredeemedBody.some((i) => i.id === instanceA.id));

  console.log('\n── 4. LG Finance overview (per-location) ──');
  const financeRes = await fetch(`${API}/api/business/locations/${location.id}/lg-finance`, { headers: authHeaders });
  const financeBody = await financeRes.json();
  check('LG finance summary succeeds', financeRes.status === 200, JSON.stringify(financeBody).slice(0, 200));
  check('Gross reflects both instances (€40 + €30 = €70), regardless of redemption', financeBody.summary?.gross_cents === 7000, JSON.stringify(financeBody.summary));

  console.log('\n── 5. Admin: verify bank details, create + pay a batch ──');
  const adminEmail = `point27-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  const overviewRes = await fetch(`${API}/api/admin/lg-payouts?search=Point27`, { headers: adminHeaders });
  const overviewBody = await overviewRes.json();
  const overviewRow = overviewBody.find((p) => p.partner_id === partner.id);
  check('Admin LG payout overview shows this business with the correct payable amount', overviewRow?.payable_cents === 4000, JSON.stringify(overviewRow));

  const preVerifyBatchRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  check('Creating a batch before bank details are verified is correctly rejected (400)', preVerifyBatchRes.status === 400, JSON.stringify(await preVerifyBatchRes.clone().json()));

  const verifyRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });
  check('Admin can verify bank details (shared verification)', verifyRes.status === 200, JSON.stringify(await verifyRes.clone().json()));

  const createBatchRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  const batchBody = await createBatchRes.json();
  check('[CORE] Creating a batch after verification succeeds, includes only the redeemed instance', createBatchRes.status === 201 && batchBody.payable_cents === 4000, JSON.stringify(batchBody));

  const { data: batchRow } = await supabaseAdmin.from('lg_payout_batch_gift_instances').select('gift_instance_id').eq('batch_id', batchBody.id);
  check('The batch locked in exactly instance A, not instance B', batchRow.length === 1 && batchRow[0].gift_instance_id === instanceA.id, JSON.stringify(batchRow));

  const secondBatchAttemptRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  check('A second batch attempt (nothing new payable) is correctly rejected (400)', secondBatchAttemptRes.status === 400, JSON.stringify(await secondBatchAttemptRes.clone().json()));

  const markPaidRes = await fetch(`${API}/api/admin/lg-payouts/batches/${batchBody.id}/mark-paid`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ reference: '[SMOKE TEST] Bank ref 12345' }) });
  const markPaidBody = await markPaidRes.json();
  check('[CORE] Marking the batch paid succeeds', markPaidRes.status === 200 && markPaidBody.status === 'paid', JSON.stringify(markPaidBody));

  console.log('\n── 6. Business-facing payout history now shows the real, paid batch ──');
  const historyRes = await fetch(`${API}/api/business/lg-payouts/batches`, { headers: authHeaders });
  const historyBody = await historyRes.json();
  check('The real, paid batch appears in the business\'s own history', historyBody.some((b) => b.id === batchBody.id && b.status === 'paid'), JSON.stringify(historyBody));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instanceA.id);
  await supabaseAdmin.from('gift_reviews').delete().in('gift_instance_id', [instanceA.id, instanceB.id]);
  await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batchBody.id);
  await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batchBody.id);
  await supabaseAdmin.from('gift_instances').delete().in('id', [instanceA.id, instanceB.id]);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
    await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
    await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  }
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  if (adminDelErr) console.log(`  (admin account still referenced: ${adminDelErr.message} — left in place, tagged [SMOKE TEST])`);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
