/**
 * scripts/smoke-test-review-shape.js
 *
 * TASK 19 — Review Shape Resolution: live regression test for the
 * customer-facing POST /api/lg/reviews/:review_token shape change (spec
 * §14/§20.5, resolved in docs/LG_USER_GAP_ANALYSIS.md open question #1).
 *
 * What this proves, against the real running server + real Supabase writes:
 *   1. A real review submitted with ONLY overall_rating + would_recommend
 *      (+ optional comment) succeeds, and the three legacy rating columns
 *      are left null on the row.
 *   2. A comment over 250 characters is REJECTED (400), not truncated.
 *   3. Submitting a second time against the same, now-submitted review_token
 *      is rejected with 409 — not a silent overwrite (the REV-03 fix).
 *   4. The merchant Reviews aggregate (business.lg.reviews.service.js)
 *      still correctly computes an average from a review submitted via the
 *      new shape (proves the shared overall_rating column still works for
 *      every existing reader, not just the new writer).
 *   5. Missing overall_rating or would_recommend is still correctly
 *      rejected (400).
 *   6. A caller that still sends the three legacy rating fields has them
 *      accepted and persisted (backward-compatible, not rejected as extras).
 *
 * Real gift_reviews rows are created via the REAL production trigger path
 * (redeemGiftInstance() → triggerReviewInvite(), imported and called
 * directly — same pattern already established by
 * scripts/smoke-test-notification-preferences.js's Test 4/5, chosen for the
 * same reason: an HTTP call would hit the separate dev-server process this
 * script can't observe, and redeemGiftInstance is a thin, no-extra-logic
 * wrapper confirmed identical to controllers/business.lg.scan.controller.js's
 * real HTTP entry point) — not fabricated directly, so the review_token this
 * script tests against is the exact one a real customer would receive.
 *
 * Uses `[SMOKE TEST]` labeling and Resend's delivered@resend.dev test-address
 * convention throughout, per this project's established convention. Not
 * cleaned up (matches the established convention for LG smoke tests).
 *
 * Usage: node scripts/smoke-test-review-shape.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';
import { listReviewsForLocation } from '../services/business.lg.reviews.service.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const BUYER_EMAIL = `delivered+lg-review-shape-smoketest-${RUN_ID}@resend.dev`;

let pass = 0;
let fail = 0;

function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

/**
 * Creates a real, fully-redeemed gift_instances row and redeems it via the
 * REAL production redemption function — this is what actually creates the
 * gift_reviews invite row (triggerReviewInvite, wired inside
 * services/lg.scan.service.js on the transition into 'redeemed'), same as a
 * genuine customer flow would. Returns the review_token.
 */
async function createRedeemedInstanceAndGetReviewToken(gift, location, owner, tag) {
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id,
      location_id: location.id,
      type: 'value',
      buyer_email: BUYER_EMAIL,
      value_cents: 500,
      balance_cents: 500, // full amount — the redeem call below fully redeems it in one shot
      price_paid_cents: 500,
      status: 'delivered',
      delivered_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw new Error(`[${tag}] failed to create test instance: ${error.message}`);

  const outcome = await redeemGiftInstance({
    gift_id_public: giftIdPublic,
    amount_cents: 500, // full balance → transitions straight to 'redeemed', triggering the review invite
    locationId: location.id,
    actor: { partnerId: owner.partner.id, actorId: owner.profileId, actorType: 'business_owner' },
  });
  if (outcome.result !== 'success') throw new Error(`[${tag}] redemption failed: ${JSON.stringify(outcome)}`);

  // triggerReviewInvite is fire-and-forget from redeemGiftInstance's own
  // caller chain — give the insert a moment to land before reading it back.
  await new Promise((r) => setTimeout(r, 500));

  const { data: review, error: reviewErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('review_token')
    .eq('gift_instance_id', instance.id)
    .maybeSingle();
  if (reviewErr) throw new Error(`[${tag}] failed to read back review invite: ${reviewErr.message}`);
  if (!review?.review_token) throw new Error(`[${tag}] no review invite was created for this redeemed instance`);

  return review.review_token;
}

async function getReview(token) {
  const res = await fetch(`${APP_URL}/api/lg/reviews/${token}`);
  return { status: res.status, body: await res.json() };
}

async function postReview(token, body) {
  const res = await fetch(`${APP_URL}/api/lg/reviews/${token}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// Minimal local partner/location/gift setup — mirrors the shape
// scripts/smoke-test-notification-preferences.js's own createOwnerAndPartner/
// createLocation helpers use, trimmed to only what this test needs.
async function setup() {
  const email = `delivered+lg-review-shape-owner-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: `SmokeTest!${RUN_ID}`,
    email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Review Shape Owner' },
  });
  if (authErr) throw new Error(`Failed to create test owner: ${authErr.message}`);
  const ownerProfileId = authUser.user.id;
  await supabaseAdmin.from('profiles').insert({ id: ownerProfileId, name: '[SMOKE TEST] Review Shape Owner', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerProfileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Review Shape QA ${RUN_ID}`,
      email,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: ownerProfileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`Failed to create test partner: ${partnerErr.message}`);

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Review Shape QA ${RUN_ID}`,
      slug: `smoke-test-lg-review-shape-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor review-shape tests.',
      description_en: 'Test location for review-shape smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id,
      type: 'value',
      title_nl: '[SMOKE TEST] Cadeaukaart',
      title_en: '[SMOKE TEST] Gift card',
      category: 'eat_drink',
      price_cents: 500,
      value_cents: 500,
      validity_days: 365,
      status: 'published',
    })
    .select()
    .single();
  if (giftErr) throw new Error(`Failed to create test gift: ${giftErr.message}`);

  return { owner: { partner, profileId: ownerProfileId }, location, gift };
}

async function main() {
  console.log('');
  console.log('🧪  TASK 19 — Review Shape Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  console.log('── Setup ─────────────────────────────────────────────');
  const { owner, location, gift } = await setup();
  console.log(`  Created location: ${location.id}, gift: ${gift.id}`);
  console.log('');

  // ── Test 1: new shape only — legacy columns stay null ──────────────────
  console.log('── Test 1: New shape (overall_rating + would_recommend only) ──');
  const token1 = await createRedeemedInstanceAndGetReviewToken(gift, location, owner, 'test1');
  const submit1 = await postReview(token1, { overall_rating: 5, would_recommend: true, comment: 'Loved it!' });
  check('POST with only overall_rating + would_recommend + comment succeeds (200)',
    submit1.status === 200 && submit1.body.status === 'success', JSON.stringify(submit1.body));

  const { data: row1 } = await supabaseAdmin
    .from('gift_reviews')
    .select('overall_rating, would_recommend, comment, price_quality_rating, category_quality_rating, service_rating, submitted_at')
    .eq('review_token', token1)
    .single();
  check('Row has overall_rating=5, would_recommend=true, comment stored, submitted_at set',
    row1.overall_rating === 5 && row1.would_recommend === true && row1.comment === 'Loved it!' && !!row1.submitted_at,
    JSON.stringify(row1));
  check('The three legacy rating columns are left null (not required by the new shape)',
    row1.price_quality_rating === null && row1.category_quality_rating === null && row1.service_rating === null,
    JSON.stringify(row1));
  console.log('');

  // ── Test 2: over-length comment is rejected, not truncated ─────────────
  console.log('── Test 2: Over-250-char comment is REJECTED, not truncated ──');
  const token2 = await createRedeemedInstanceAndGetReviewToken(gift, location, owner, 'test2');
  const longComment = 'x'.repeat(251);
  const submit2 = await postReview(token2, { overall_rating: 4, would_recommend: true, comment: longComment });
  check('POST with a 251-char comment returns 400 (not 200 with a truncated value)',
    submit2.status === 400, JSON.stringify(submit2.body));

  const { data: row2 } = await supabaseAdmin.from('gift_reviews').select('submitted_at, comment').eq('review_token', token2).single();
  check('The rejected submission left the row unsubmitted (no partial write)',
    row2.submitted_at === null && row2.comment === null, JSON.stringify(row2));

  // Prove exactly 250 chars is accepted (boundary check)
  const exactComment = 'x'.repeat(250);
  const submit2b = await postReview(token2, { overall_rating: 4, would_recommend: true, comment: exactComment });
  check('POST with exactly a 250-char comment succeeds (boundary is inclusive)',
    submit2b.status === 200, JSON.stringify(submit2b.body));
  console.log('');

  // ── Test 3: resubmission is rejected (REV-03 fix) ───────────────────────
  console.log('── Test 3: Resubmission against an already-submitted token is rejected ──');
  const resubmit = await postReview(token1, { overall_rating: 1, would_recommend: false, comment: 'Changed my mind' });
  check('Second POST against the same (already-submitted from Test 1) token returns 409',
    resubmit.status === 409, JSON.stringify(resubmit.body));

  const { data: row1After } = await supabaseAdmin
    .from('gift_reviews')
    .select('overall_rating, would_recommend, comment')
    .eq('review_token', token1)
    .single();
  check('The original submission was NOT overwritten by the rejected resubmission attempt',
    row1After.overall_rating === 5 && row1After.would_recommend === true && row1After.comment === 'Loved it!',
    JSON.stringify(row1After));
  console.log('');

  // ── Test 4: merchant aggregate still computes correctly from the new shape ──
  console.log('── Test 4: Merchant Reviews aggregate reads the new-shape submissions correctly ──');
  const { summary } = await listReviewsForLocation(location.id);
  // Two submitted reviews from this location so far: token1 (5) and token2 (4, via the boundary-check submission)
  check('Aggregate summary.count reflects exactly 2 submitted reviews for this location',
    summary.count === 2, JSON.stringify(summary));
  check('Aggregate summary.average_rating is (5 + 4) / 2 = 4.5',
    summary.average_rating === 4.5, JSON.stringify(summary));
  console.log('');

  // ── Test 5: missing overall_rating / would_recommend still rejected ────
  console.log('── Test 5: Missing required fields still rejected (400) ──');
  const token5 = await createRedeemedInstanceAndGetReviewToken(gift, location, owner, 'test5');
  const missingRating = await postReview(token5, { would_recommend: true });
  check('Missing overall_rating returns 400', missingRating.status === 400, JSON.stringify(missingRating.body));

  const missingRecommend = await postReview(token5, { overall_rating: 3 });
  check('Missing would_recommend returns 400', missingRecommend.status === 400, JSON.stringify(missingRecommend.body));

  const { data: row5 } = await supabaseAdmin.from('gift_reviews').select('submitted_at').eq('review_token', token5).single();
  check('Neither rejected attempt left the row submitted', row5.submitted_at === null, JSON.stringify(row5));
  console.log('');

  // ── Test 6: legacy rating fields still accepted if a caller sends them ──
  console.log('── Test 6: Legacy rating fields still accepted (backward-compatible) ──');
  const token6 = await createRedeemedInstanceAndGetReviewToken(gift, location, owner, 'test6');
  const submit6 = await postReview(token6, {
    overall_rating: 5, would_recommend: true,
    price_quality_rating: 4, category_quality_rating: 5, service_rating: 3,
  });
  check('POST including the three legacy fields alongside the new shape still succeeds (200)',
    submit6.status === 200, JSON.stringify(submit6.body));

  const { data: row6 } = await supabaseAdmin
    .from('gift_reviews')
    .select('price_quality_rating, category_quality_rating, service_rating')
    .eq('review_token', token6)
    .single();
  check('Legacy fields were persisted when provided (not silently dropped)',
    row6.price_quality_rating === 4 && row6.category_quality_rating === 5 && row6.service_rating === 3,
    JSON.stringify(row6));
  console.log('');

  // ── GET context still works and now includes comment ───────────────────
  console.log('── GET review context includes the new comment field ──');
  const getRes = await getReview(token1);
  check('GET /api/lg/reviews/:token returns the submitted comment', getRes.body?.comment === 'Loved it!', JSON.stringify(getRes.body));
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log(`  Test data created this run (not cleaned up, per this project's established convention):`);
  console.log(`    partner:  ${owner.partner.id}`);
  console.log(`    location: ${location.id}`);
  console.log(`    gift:     ${gift.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
