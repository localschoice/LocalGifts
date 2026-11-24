/**
 * scripts/verify-lg-payout-request.js
 *
 * LocalGifts 1.0 section "Business Dashboard": "Request payouts. Payout requests are available from EUR 50 in eligible balance, either partially
 * or in full." Drives the real endpoints with a real business + real admin: minimum, bank-details gate, partial request (oldest gifts first, one
 * gift split), over-limit, cancel (money freed again), two simultaneous requests, full request, admin visibility, mark paid, and that a paid
 * request cannot be cancelled. Needs migration 196 and the backend on :3001.
 *
 * Usage: node scripts/verify-lg-payout-request.js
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
  if (cond) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label}${extra ? ` - ${extra}` : ''}`); }
}
const json = (headers, body) => ({ method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });

async function main() {
  console.log('\nLG payout requests\n');

  const probe = await supabaseAdmin.from('lg_payout_batches').select('requested_by_partner').limit(1);
  if (probe.error) { console.log('Migration 196 is not applied yet.'); process.exit(2); }

  const ownerEmail = `payreq-owner-${RUN}@example.com`;
  const ownerPassword = `SmokeTest!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: ownerPassword, email_confirm: true, user_metadata: { name: '[SMOKE TEST] PayReq Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] PayReq Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] PayReq Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] PayReq Biz ${RUN}`, slug: `smoke-payreq-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 PayReq St', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] PayReq Gift', title_en: '[SMOKE TEST] PayReq Gift',
    category: 'eat_drink', price_cents: 4000, value_cents: 4000, status: 'published',
  }).select().single();

  const instanceIds = [];
  async function redeemedInstance(cents, tag) {
    const pub = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    const { data: inst } = await supabaseAdmin.from('gift_instances').insert({
      gift_id_public: pub, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: location.id, type: 'value',
      buyer_email: `delivered+payreq${tag}-${RUN}@resend.dev`, is_gift: false,
      value_cents: cents, balance_cents: cents, price_paid_cents: cents,
      status: 'delivered', delivered_at: new Date().toISOString(),
    }).select().single();
    await redeemGiftInstance({ gift_id_public: pub, amount_cents: cents, locationId: location.id, actor: { partnerId: null, actorId: null, actorType: 'business_owner' } });
    instanceIds.push(inst.id);
    return inst;
  }
  const instA = await redeemedInstance(4000, 'a'); // EUR 40, redeemed first
  await new Promise((r) => setTimeout(r, 1200));
  const instC = await redeemedInstance(3000, 'c'); // EUR 30, redeemed second -> EUR 70 available

  const loginRes = await fetch(`${API}/api/auth/login`, json({ 'Content-Type': 'application/json' }, { email: ownerEmail, password: ownerPassword }));
  const { access_token: token } = await loginRes.json();
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const request = (amount) => fetch(`${API}/api/business/lg-payouts/request`, json(auth, { amount_cents: amount }));
  const summary = async () => (await fetch(`${API}/api/business/lg-payouts/summary`, { headers: auth })).json();

  console.log('-- gates --');
  const s0 = await summary();
  check('summary shows EUR 70 available and the EUR 50 minimum', s0.payable_cents === 7000 && s0.min_request_cents === 5000, JSON.stringify(s0));
  let r = await request(5000);
  check('request before bank details exist is rejected (not_verified)', r.status === 400 && (await r.json()).error === 'not_verified');

  await fetch(`${API}/api/business/payout-details`, { method: 'PATCH', headers: auth, body: JSON.stringify({ account_holder_name: '[SMOKE TEST] PayReq', iban: 'NL91ABNA0417164300', bank_name: '[SMOKE TEST] Bank', agree_to_terms: true }) });
  r = await request(5000);
  check('request with bank details not yet verified is rejected', r.status === 400 && (await r.json()).error === 'not_verified');

  const adminEmail = `payreq-admin-${RUN}@example.com`;
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
  const { token: adminToken } = await (await fetch(`${API}/api/admin/login`, json({ 'Content-Type': 'application/json' }, { email: adminEmail, password: 'TestAdminPass123!' }))).json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
  await fetch(`${API}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });

  r = await request(4900);
  check('below EUR 50 is rejected (below_minimum)', r.status === 400 && (await r.json()).error === 'below_minimum');
  r = await request(7001);
  check('more than the available balance is rejected', r.status === 400 && (await r.json()).error === 'amount_exceeds_balance');
  r = await request(1250.5);
  check('a non-whole-cent amount is rejected', r.status === 400);

  console.log('-- partial request --');
  r = await request(6000);
  const partial = await r.json();
  check('EUR 60 request creates a pending batch flagged as requested by the business', r.status === 201 && partial.status === 'pending' && partial.payable_cents === 6000 && partial.requested_by_partner === true && partial.created_by === null, JSON.stringify(partial));
  const { data: lockedRows } = await supabaseAdmin.from('lg_payout_batch_gift_instances').select('gift_instance_id, amount_cents').eq('batch_id', partial.id);
  const byInst = Object.fromEntries((lockedRows ?? []).map((x) => [x.gift_instance_id, x.amount_cents]));
  check('oldest gift taken whole (EUR 40) and the next one split (EUR 20 of 30)', byInst[instA.id] === 4000 && byInst[instC.id] === 2000 && lockedRows.length === 2, JSON.stringify(lockedRows));
  const s1 = await summary();
  check('available balance drops to the EUR 10 left over', s1.payable_cents === 1000, JSON.stringify(s1));
  r = await request(5000);
  check('a second request can no longer exceed what is left', r.status === 400 && (await r.json()).error === 'amount_exceeds_balance');

  console.log('-- cancel --');
  const cancelRes = await fetch(`${API}/api/business/lg-payouts/batches/${partial.id}/cancel`, json(auth));
  check('business can cancel its own pending request', cancelRes.status === 200, JSON.stringify(await cancelRes.clone().json()));
  const s2 = await summary();
  check('cancelling frees the money: EUR 70 available again', s2.payable_cents === 7000, JSON.stringify(s2));

  console.log('-- two requests at once --');
  const [ra, rb] = await Promise.all([request(5000), request(5000)]);
  const codes = [ra.status, rb.status].sort();
  check('only one of two simultaneous EUR 50 requests succeeds', codes[0] === 201 && codes[1] >= 400, `statuses ${ra.status}/${rb.status}`);
  const s3 = await summary();
  check('balance reflects exactly one EUR 50 lock (EUR 20 left, no double-lock)', s3.payable_cents === 2000, JSON.stringify(s3));
  const winner = ra.status === 201 ? await ra.json() : await rb.json();
  await fetch(`${API}/api/business/lg-payouts/batches/${winner.id}/cancel`, json(auth));

  console.log('-- full balance, admin side, paid --');
  r = await request(7000);
  const full = await r.json();
  check('requesting the full EUR 70 works', r.status === 201 && full.payable_cents === 7000, JSON.stringify(full));
  const s4 = await summary();
  check('nothing left available afterwards', s4.payable_cents === 0, JSON.stringify(s4));

  const overview = (await (await fetch(`${API}/api/admin/lg-payouts?search=PayReq`, { headers: adminHeaders })).json()).find((p) => p.partner_id === partner.id);
  check('admin overview flags the pending request with its amount', overview?.pending_request_count === 1 && overview?.pending_request_cents === 7000, JSON.stringify(overview));
  const detail = await (await fetch(`${API}/api/admin/lg-payouts/${partner.id}`, { headers: adminHeaders })).json();
  check('admin detail shows the batch as requested by the business', detail.batches?.some((b) => b.id === full.id && b.requested_by_partner === true));

  const paid = await fetch(`${API}/api/admin/lg-payouts/batches/${full.id}/mark-paid`, json(adminHeaders, { reference: '[SMOKE TEST] PayReq ref' }));
  check('admin can mark the request paid', paid.status === 200 && (await paid.json()).status === 'paid');
  const history = await (await fetch(`${API}/api/business/lg-payouts/batches`, { headers: auth })).json();
  check('business history shows it as paid', history.some((b) => b.id === full.id && b.status === 'paid'));
  const cancelPaid = await fetch(`${API}/api/business/lg-payouts/batches/${full.id}/cancel`, json(auth));
  check('a paid request can no longer be cancelled (409)', cancelPaid.status === 409);

  console.log(`\n${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up...');
  const { data: batches } = await supabaseAdmin.from('lg_payout_batches').select('id').eq('partner_id', partner.id);
  const batchIds = (batches ?? []).map((b) => b.id);
  if (batchIds.length) {
    await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().in('batch_id', batchIds);
    await supabaseAdmin.from('lg_payout_batches').delete().in('id', batchIds);
  }
  await supabaseAdmin.from('gift_redemptions').delete().in('gift_instance_id', instanceIds);
  await supabaseAdmin.from('gift_reviews').delete().in('gift_instance_id', instanceIds);
  await supabaseAdmin.from('gift_instances').delete().in('id', instanceIds);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} - left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
    await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
    await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  }
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  if (adminDelErr) console.log(`  (admin account still referenced: ${adminDelErr.message} - left in place, tagged [SMOKE TEST])`);
  console.log('Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\nCrashed:', err);
  process.exit(1);
});
