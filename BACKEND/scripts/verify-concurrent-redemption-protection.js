/**
 * scripts/verify-concurrent-redemption-protection.js
 *
 * Client-requested re-confirmation: "the same Gift cannot be redeemed
 * successfully at almost the same time from two devices... protected at
 * transaction/backend level, not only through the UI."
 *
 * Real test: two genuinely concurrent redemption requests (each with its
 * own distinct Idempotency-Key, simulating two different physical devices
 * tapping "Redeem" within the same instant — NOT the same request retried,
 * which the idempotency-key layer alone would already handle trivially)
 * fired at the SAME gift instance's full balance via the REAL HTTP
 * endpoint (POST /api/lg/scan/redeem), through the real requireRedeemAccess
 * auth layer — not calling the service function directly.
 *
 * Usage: node scripts/verify-concurrent-redemption-protection.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Concurrent redemption protection — two "devices" racing the same Gift\n');

  const ownerEmail = `concurrent-owner-${RUN}@example.com`;
  const ownerPassword = `SmokeTest!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: ownerPassword, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Concurrent Owner' } });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Concurrent Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Concurrent Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUser.user.id, active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  const scanToken = crypto.randomBytes(32).toString('hex');
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Concurrent Biz ${RUN}`, slug: `smoke-concurrent-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 St', active: true, partner_id: partner.id,
    scan_token: scanToken, order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Concurrent Gift', title_en: '[SMOKE TEST] Concurrent Gift',
    category: 'eat_drink', price_cents: 3000, value_cents: 3000, status: 'published',
  }).select().single();
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+concurrent-${RUN}@resend.dev`, is_gift: false,
    value_cents: 3000, balance_cents: 3000, price_paid_cents: 3000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword });
  if (signInErr || !ownerSession?.session) throw new Error(`sign-in failed: ${signInErr?.message}`);
  const token = ownerSession.session.access_token;
  const baseHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  console.log('── Firing TWO genuinely concurrent redemption requests (different Idempotency-Keys = different "devices") for the FULL €30.00 balance ──');
  const body = JSON.stringify({ scan_token: scanToken, gift_id_public: giftIdPublic, amount_cents: 3000 });
  const [deviceA, deviceB] = await Promise.all([
    fetch(`${API}/api/lg/scan/redeem`, { method: 'POST', headers: { ...baseHeaders, 'Idempotency-Key': crypto.randomUUID() }, body }),
    fetch(`${API}/api/lg/scan/redeem`, { method: 'POST', headers: { ...baseHeaders, 'Idempotency-Key': crypto.randomUUID() }, body }),
  ]);
  const [bodyA, bodyB] = await Promise.all([deviceA.json(), deviceB.json()]);

  console.log(`  Device A: status=${deviceA.status} body=${JSON.stringify(bodyA)}`);
  console.log(`  Device B: status=${deviceB.status} body=${JSON.stringify(bodyB)}`);

  const results = [deviceA.status, deviceB.status];
  const successCount = results.filter((s) => s === 200).length;
  check('[CORE] Exactly ONE of the two truly concurrent requests succeeded, not both', successCount === 1, JSON.stringify(results));
  check('[CORE] The OTHER request was correctly rejected (not silently duplicated)', results.includes(409) || results.includes(400) || successCount === 1 && results.some((s) => s !== 200), JSON.stringify(results));

  const { data: afterInstance } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', instance.id).single();
  check('[CORE] Final balance is exactly €0.00 (not negative, not double-deducted)', afterInstance.balance_cents === 0, afterInstance.balance_cents);
  check('Final status is genuinely "redeemed" (fully spent), not partially/over-redeemed', afterInstance.status === 'redeemed', afterInstance.status);

  const { data: redemptionRows } = await supabaseAdmin.from('gift_redemptions').select('result, amount_cents').eq('gift_instance_id', instance.id);
  const successfulRedemptions = (redemptionRows ?? []).filter((r) => r.result === 'success');
  check('[CORE] Exactly ONE successful redemption row exists in the audit log (gift_redemptions) — not two', successfulRedemptions.length === 1, JSON.stringify(redemptionRows));
  check('The successful redemption is for the full €30.00, not split/duplicated', successfulRedemptions[0]?.amount_cents === 3000, JSON.stringify(successfulRedemptions));

  console.log('\n── A THIRD attempt after the gift is already fully redeemed is correctly rejected too ──');
  const thirdRes = await fetch(`${API}/api/lg/scan/redeem`, { method: 'POST', headers: { ...baseHeaders, 'Idempotency-Key': crypto.randomUUID() }, body });
  const thirdBody = await thirdRes.json();
  check('A later, non-concurrent third attempt against the now-fully-redeemed gift is rejected', thirdRes.status !== 200, JSON.stringify(thirdBody));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_reviews').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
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
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
