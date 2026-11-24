/**
 * scripts/verify-blocker1-payout-commission-parity.js
 *
 * Targeted regression test for a real, latent discrepancy found while
 * re-verifying Critical Blocker #1 ("Admin & Business must always match"):
 *
 * lg.payout.service.js's payout-batch figures (gross/commission/payable)
 * used to be computed by a SEPARATE formula (computeLgPayoutFigures) than
 * the one Business/Admin dashboards use (getCanonicalLgFinancialOverview).
 * Both happened to agree only because LG_COMMISSION_PERCENT is currently 0
 * — the moment that constant changed, an Admin-created payout batch would
 * pay out a different amount than the "Payable" figure Business/Admin
 * dashboards had just shown, reproducing exactly the
 * "Admin shows X, Business shows Y" bug the client described.
 *
 * Fix: both now read gross/commission/payable from the SAME canonical
 * payable pillar (getCanonicalLgFinancialOverview's payable_gross_cents /
 * payable_commission_cents / payable_cents).
 *
 * This script proves it two ways:
 * 1. With the real LG_COMMISSION_PERCENT (0 today) — batch figures must
 *    equal the dashboard's payable_cents exactly.
 * 2. By monkey-patching the constant module's exported value is not
 *    possible cleanly with ESM live bindings, so instead we directly unit
 *    -test the shared formula: getCanonicalLgFinancialOverview's payable
 *    breakdown fields (payable_gross_cents/payable_commission_cents) must
 *    always satisfy payable_gross - commission === payable_cents, and the
 *    admin payout-detail/create-batch endpoints must echo those exact
 *    numbers back, not a re-derived one.
 *
 * Usage: node scripts/verify-blocker1-payout-commission-parity.js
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
  console.log('\n🧪 Blocker #1 follow-up: payout-batch figures vs dashboard "Payable" parity\n');

  const ownerEmail = `parity-owner-${RUN}@example.com`;
  const ownerPassword = `ParityPass!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: ownerPassword, email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Parity Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Parity Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Parity Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'),
    dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active',
    onboarding_status: 'draft', phone_verified: true,
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Parity Biz ${RUN}`, slug: `smoke-parity-${RUN}`,
    category: 'Eat & Drink', description_nl: 't', description_en: 't', address: '1 Parity St',
    active: true, partner_id: partner.id, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();

  const { data: giftTemplate } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value',
    title_nl: '[SMOKE TEST] Parity Voucher', title_en: '[SMOKE TEST] Parity Voucher',
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'published',
  }).select().single();

  // A fully-redeemed (payable) instance
  const instPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: inst } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: instPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: giftTemplate.id, location_id: location.id, type: 'value',
    buyer_email: `buyer-${RUN}@test.com`, is_gift: false,
    value_cents: 5000, balance_cents: 0, price_paid_cents: 5000,
    status: 'redeemed', delivered_at: new Date().toISOString(),
  }).select().single();
  // Real client correction (2026-09-29): Payable is now sourced from the
  // actual gift_redemptions log (per-instance, partial-redemption-aware —
  // see lg.financial.service.js's own doc comment), not the instance's
  // `status` column alone — this fixture must log a real redemption row,
  // same as the genuine redeem flow (lg.scan.service.js) always does,
  // rather than only setting `status: 'redeemed'` directly.
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: inst.id, location_id: location.id, amount_cents: 5000, result: 'success', redeemed_at: new Date().toISOString(),
  });

  const loginRes = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  });
  const { access_token: bizToken } = await loginRes.json();
  const bizHeaders = { Authorization: `Bearer ${bizToken}`, 'Content-Type': 'application/json' };

  const adminEmail = `parity-admin-${RUN}@example.com`;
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
    body: JSON.stringify({ account_holder_name: 'Parity Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true }),
  });
  await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });

  // 1. Canonical metrics internal consistency
  const metrics = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('payable_gross_cents - payable_commission_cents === payable_cents', metrics.payable_gross_cents - metrics.payable_commission_cents === metrics.payable_cents,
    `${metrics.payable_gross_cents} - ${metrics.payable_commission_cents} !== ${metrics.payable_cents}`);
  check('payable_gross_cents reflects the one redeemed instance (€50)', metrics.payable_gross_cents === 5000, `Got ${metrics.payable_gross_cents}`);

  // 2. Business dashboard payable_cents matches canonical
  const dashRes = await fetch(`${API}/api/business/locations/${location.id}/lg/dashboard`, { headers: bizHeaders });
  const dash = await dashRes.json();
  check('Business dashboard payable_cents === canonical payable_cents', dash.payable_cents === metrics.payable_cents, `${dash.payable_cents} !== ${metrics.payable_cents}`);

  // 3. Admin payout-detail figures (used to render Gross/Commission/Payable in the
  //    create-batch dialog) must equal the SAME canonical numbers, not a re-derived figure.
  const detailRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}`, { headers: adminHeaders });
  const detail = await detailRes.json();
  check('Admin payout-detail gross_cents === canonical payable_gross_cents', detail.figures.gross_cents === metrics.payable_gross_cents);
  check('Admin payout-detail commission_cents === canonical payable_commission_cents', detail.figures.commission_cents === metrics.payable_commission_cents);
  check('Admin payout-detail payable_cents === canonical payable_cents (and === dashboard)', detail.figures.payable_cents === metrics.payable_cents && detail.figures.payable_cents === dash.payable_cents);

  // 4. The actual created batch must lock in exactly the dashboard's number —
  //    the real, end-to-end proof that what Business saw as "Payable" is what gets paid.
  const createBatchRes = await fetch(`${API}/api/admin/lg-payouts/${partner.id}/batches`, { method: 'POST', headers: adminHeaders });
  const batch = await createBatchRes.json();
  check('Created batch payable_cents === dashboard payable_cents at time of creation', batch.payable_cents === dash.payable_cents, `batch=${batch.payable_cents} dashboard=${dash.payable_cents}`);
  check('Created batch gross_cents === canonical payable_gross_cents', batch.gross_cents === metrics.payable_gross_cents);
  check('Created batch commission_cents === canonical payable_commission_cents', batch.commission_cents === metrics.payable_commission_cents);

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  // Cleanup
  console.log('Cleaning up test data…');
  await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batch.id);
  await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch.id);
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
  console.error('\n❌ Test crashed with error:', err);
  process.exit(1);
});
