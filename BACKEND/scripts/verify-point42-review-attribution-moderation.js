/**
 * scripts/verify-point42-review-attribution-moderation.js
 *
 * Pre-launch 50-point check #42 — "Review attribution + moderation": does
 * the review appear against the correct Gift/Business, and can Admin
 * handle obvious abuse/spam appropriately?
 *
 * Real gap found and fixed this round: attribution already worked, but
 * Admin had NO way to hide an abusive/spam review anywhere (services/
 * admin.lg.service.js:listReviews was, and every reader of gift_reviews
 * still is, otherwise fully read-only) — migration 154 + hideReview/
 * unhideReview close it. This script verifies both halves live.
 *
 * Usage: node scripts/verify-point42-review-attribution-moderation.js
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
  console.log('\n🧪 Pre-launch #42 — Review attribution + moderation\n');

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point42 Partner ${RUN}`, email: `point42-${RUN}@example.com`,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    active: true, status: 'active', onboarding_status: 'live', phone_verified: true,
  }).select().single();
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point42 Biz ${RUN}`, slug: `smoke-point42-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point42 St', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point42 Gift', title_en: '[SMOKE TEST] Point42 Gift',
    category: 'eat_drink', price_cents: 2000, value_cents: 2000, status: 'published',
  }).select().single();
  // A second, unrelated business+gift — proves a review never gets
  // misattributed to the wrong Gift/Business.
  const { data: otherLocation } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point42 OTHER Biz ${RUN}`, slug: `smoke-point42-other-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '2 Point42 St', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+point42-${RUN}@resend.dev`, is_gift: false,
    value_cents: 2000, balance_cents: 2000, price_paid_cents: 2000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  await redeemGiftInstance({ gift_id_public: giftIdPublic, amount_cents: 2000, locationId: location.id, actor: { partnerId: null, actorId: null, actorType: 'business_owner' } });
  await new Promise((r) => setTimeout(r, 700));
  const { data: reviewRow } = await supabaseAdmin.from('gift_reviews').select('review_token').eq('gift_instance_id', instance.id).single();

  await fetch(`${API}/api/lg/reviews/${reviewRow.review_token}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ overall_rating: 1, would_recommend: false, comment: '[SMOKE TEST] SPAM buy crypto now www.spam.example' }),
  });

  const adminEmail = `point42-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) });
  const loginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await loginRes.json();
  const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };

  console.log('── 1. Attribution: the review correctly ties to the right Gift/Business ──');
  const listRes = await fetch(`${API}/api/admin/lg/reviews?location_id=${location.id}`, { headers: authHeaders });
  const listBody = await listRes.json();
  const adminRow = (listBody.reviews ?? []).find((r) => r.gift_instance?.gift_id_public === giftIdPublic);
  check('Admin review list request succeeds', listRes.status === 200, JSON.stringify(listBody).slice(0, 200));
  check('[THE CORE CHECK] The review appears attributed to the CORRECT location (name matches)', adminRow?.location?.name === location.name, JSON.stringify(adminRow));
  check('The review appears attributed to the CORRECT Gift (title matches)', (adminRow?.gift_instance?.gift?.title_en ?? adminRow?.gift_instance?.gift?.title_nl) === gift.title_en, JSON.stringify(adminRow));

  const otherLocationRes = await fetch(`${API}/api/admin/lg/reviews?location_id=${otherLocation.id}`, { headers: authHeaders });
  const otherLocationBody = await otherLocationRes.json();
  check('The review does NOT appear when filtering by the unrelated OTHER business', !(otherLocationBody.reviews ?? []).some((r) => r.id === adminRow?.id), JSON.stringify(otherLocationBody.reviews));

  console.log('\n── 2. Moderation: Admin can hide obvious abuse/spam ──');
  const missingReasonRes = await fetch(`${API}/api/admin/lg/reviews/${adminRow.id}/hide`, { method: 'POST', headers: authHeaders, body: JSON.stringify({}) });
  check('Hiding WITHOUT a reason is rejected (400) — a moderation action needs a real reason', missingReasonRes.status === 400, JSON.stringify(await missingReasonRes.json()));

  const hideRes = await fetch(`${API}/api/admin/lg/reviews/${adminRow.id}/hide`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ reason: 'Obvious spam/crypto scam comment' }) });
  check('[THE CORE CHECK] Hiding a review with a real reason succeeds (200)', hideRes.status === 200, JSON.stringify(await hideRes.json()));

  console.log('\n── 3. A hidden review disappears from every customer/merchant-facing surface ──');
  const { getRatingAggregatesForLocations } = await import('../services/lg.public.service.js');
  const ratingMap = await getRatingAggregatesForLocations([location.id]);
  check('The hidden review is excluded from the location rating aggregate (count is 0, not 1)', (ratingMap.get(location.id)?.count ?? 0) === 0, JSON.stringify(ratingMap.get(location.id)));

  const { listReviewsForLocation } = await import('../services/business.lg.reviews.service.js');
  const merchantView = await listReviewsForLocation(location.id, {});
  check('The hidden review is excluded from the merchant-facing Reviews list', !merchantView.reviews.some((r) => r.id === adminRow.id), JSON.stringify(merchantView.reviews));
  check('The hidden review is excluded from the merchant aggregate count', merchantView.summary.count === 0, JSON.stringify(merchantView.summary));

  console.log('\n── 4. The review stays visible, flagged, and reversible in Admin itself ──');
  const adminAfterHideRes = await fetch(`${API}/api/admin/lg/reviews?location_id=${location.id}`, { headers: authHeaders });
  const adminAfterHideBody = await adminAfterHideRes.json();
  const hiddenRow = (adminAfterHideBody.reviews ?? []).find((r) => r.id === adminRow.id);
  check('The review is STILL visible in Admin\'s own list after hiding (not deleted)', !!hiddenRow);
  check('Admin\'s list shows it as hidden, with the reason recorded', !!hiddenRow?.hidden_at && hiddenRow?.hidden_reason === 'Obvious spam/crypto scam comment', JSON.stringify(hiddenRow));

  const doubleHideRes = await fetch(`${API}/api/admin/lg/reviews/${adminRow.id}/hide`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ reason: 'trying again' }) });
  check('Hiding an already-hidden review is rejected (409), not silently accepted twice', doubleHideRes.status === 409, JSON.stringify(await doubleHideRes.json()));

  const unhideRes = await fetch(`${API}/api/admin/lg/reviews/${adminRow.id}/unhide`, { method: 'POST', headers: authHeaders });
  check('[REVERSIBLE] Unhiding succeeds (200)', unhideRes.status === 200, JSON.stringify(await unhideRes.json()));

  const ratingMapAfterUnhide = await getRatingAggregatesForLocations([location.id]);
  check('After unhiding, the review counts again in the public rating aggregate', (ratingMapAfterUnhide.get(location.id)?.count ?? 0) === 1, JSON.stringify(ratingMapAfterUnhide.get(location.id)));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_reviews').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('locations').delete().eq('id', otherLocation.id);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  if (partnerDelErr) console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  if (adminDelErr) console.log(`  (admin account still referenced by the audit trail this test itself created: ${adminDelErr.message} — left in place, tagged [SMOKE TEST])`);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
