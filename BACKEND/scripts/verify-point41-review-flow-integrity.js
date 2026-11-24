/**
 * scripts/verify-point41-review-flow-integrity.js
 *
 * Pre-launch 50-point check #41 — "Review flow + integrity": does review
 * support 1-5 stars, Yes/No recommend, optional comment, and can only the
 * correct eligible recipient submit the intended review, without
 * unintended duplicates?
 *
 * Real end-to-end against the live /api/lg/reviews/:token endpoints.
 *
 * Usage: node scripts/verify-point41-review-flow-integrity.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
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
  console.log('\n🧪 Pre-launch #41 — Review flow + integrity\n');

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point41 Biz ${RUN}`, slug: `smoke-point41-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point41 St', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point41 Gift', title_en: '[SMOKE TEST] Point41 Gift',
    category: 'eat_drink', price_cents: 2000, value_cents: 2000, status: 'published',
  }).select().single();
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+point41-${RUN}@resend.dev`, recipient_email: `delivered+point41-recipient-${RUN}@resend.dev`,
    is_gift: true, value_cents: 2000, balance_cents: 2000, price_paid_cents: 2000,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();

  console.log('── Setup: fully redeem the gift to trigger a real review invite ──');
  const redemption = await redeemGiftInstance({
    gift_id_public: giftIdPublic, amount_cents: 2000, locationId: location.id,
    actor: { partnerId: null, actorId: null, actorType: 'business_owner' },
  });
  check('Full redemption succeeds', redemption.result === 'success', JSON.stringify(redemption));
  await new Promise((r) => setTimeout(r, 700));

  const { data: reviewRow } = await supabaseAdmin.from('gift_reviews').select('review_token').eq('gift_instance_id', instance.id).maybeSingle();
  check('A real review invite (unguessable token) was created', !!reviewRow?.review_token);
  const token = reviewRow?.review_token;

  console.log('\n── 1. Eligibility: only the correct token can access/submit ──');
  const wrongTokenRes = await fetch(`${API}/api/lg/reviews/not-a-real-token-${RUN}`);
  check('An unknown/wrong review_token returns 404, not the real form', wrongTokenRes.status === 404, wrongTokenRes.status);

  const getRes = await fetch(`${API}/api/lg/reviews/${token}`);
  const getBody = await getRes.json();
  check('The correct token retrieves the review context (real gift/location data)', getRes.status === 200 && getBody.location?.name === location.name, JSON.stringify(getBody).slice(0, 200));

  console.log('\n── 2. Shape validation — 1-5 stars, Yes/No, optional comment ──');
  const badRatingRes = await fetch(`${API}/api/lg/reviews/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ overall_rating: 6, would_recommend: true }) });
  check('overall_rating=6 (out of 1-5 range) is rejected (400)', badRatingRes.status === 400, JSON.stringify(await badRatingRes.json()));

  const missingRecommendRes = await fetch(`${API}/api/lg/reviews/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ overall_rating: 5 }) });
  check('Missing would_recommend (Yes/No) is rejected (400)', missingRecommendRes.status === 400, JSON.stringify(await missingRecommendRes.json()));

  const tooLongCommentRes = await fetch(`${API}/api/lg/reviews/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ overall_rating: 5, would_recommend: true, comment: 'x'.repeat(251) }) });
  check('A comment over 250 chars is rejected (400)', tooLongCommentRes.status === 400, JSON.stringify(await tooLongCommentRes.json()));

  const submitRes = await fetch(`${API}/api/lg/reviews/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ overall_rating: 5, would_recommend: true, comment: 'Great gift!' }) });
  check('[THE CORE SUBMIT] A valid 5-star + Yes + comment submission succeeds (200)', submitRes.status === 200, JSON.stringify(await submitRes.json()));

  const { data: saved } = await supabaseAdmin.from('gift_reviews').select('overall_rating, would_recommend, comment, submitted_at').eq('review_token', token).single();
  check('The real DB row reflects exactly what was submitted', saved.overall_rating === 5 && saved.would_recommend === true && saved.comment === 'Great gift!' && !!saved.submitted_at, JSON.stringify(saved));

  console.log('\n── 3. No unintended duplicates ──');
  const dupRes = await fetch(`${API}/api/lg/reviews/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ overall_rating: 1, would_recommend: false, comment: 'trying to overwrite' }) });
  check('[THE CORE CHECK] Resubmitting against the SAME token is rejected (409), not silently overwritten', dupRes.status === 409, JSON.stringify(await dupRes.json()));

  const { data: afterDup } = await supabaseAdmin.from('gift_reviews').select('overall_rating, would_recommend, comment').eq('review_token', token).single();
  check('The original review data is untouched after the rejected duplicate attempt', afterDup.overall_rating === 5 && afterDup.would_recommend === true && afterDup.comment === 'Great gift!', JSON.stringify(afterDup));

  // A second gift_instance can never insert a second row against the SAME instance — DB UNIQUE backstop, confirmed via migration read (gift_instance_id UNIQUE, 117_localgifts_core.sql:115).
  let dbLevelDupError = null;
  try {
    await supabaseAdmin.from('gift_reviews').insert({ gift_instance_id: instance.id, review_token: crypto.randomBytes(12).toString('hex'), location_id: location.id }).throwOnError();
  } catch (err) {
    dbLevelDupError = err;
  }
  check('[DB-LEVEL BACKSTOP] A second gift_reviews row for the same gift_instance_id is rejected at the database level (UNIQUE constraint), not just app logic', !!dbLevelDupError, dbLevelDupError?.message);

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('gift_reviews').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', instance.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', instance.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
