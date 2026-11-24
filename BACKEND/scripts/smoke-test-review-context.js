/**
 * scripts/smoke-test-review-context.js
 *
 * TASK 30 — live regression test for the two additive backend changes this
 * task made:
 *   Part A: GET /api/lg/reviews/:review_token now includes `gift.image_url`
 *           and a real `used_at` (reusing lg.customer.service.js's own
 *           getLatestRedemptionAt lookup — not a third version of it).
 *   Part E: GET /api/lg/me/gifts/:instanceId now includes `review` (either
 *           null for a redeemed instance with no invite yet, or
 *           { review_token, submitted_at } once one exists) so My Gift
 *           Detail can offer an in-app "Leave a review" link.
 *
 * Real gift_reviews rows are created via the REAL production trigger path
 * (redeemGiftInstance() → triggerReviewInvite()), same pattern
 * smoke-test-review-shape.js (TASK 19) already established — not fabricated
 * directly, so the review_token this script tests against is the exact one
 * a real customer would receive.
 *
 * Uses `[SMOKE TEST]` labeling and delivered+...@resend.dev test addresses.
 * Not cleaned up (established convention for LG smoke tests).
 *
 * Usage: node scripts/smoke-test-review-context.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-review-ctx-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInErr) throw new Error(`createConfirmedCustomer(${tag}) sign-in: ${signInErr.message}`);
  return { id: authUser.user.id, email, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function setup() {
  const ownerEmail = `delivered+lg-review-ctx-partnerowner-${RUN_ID}@resend.dev`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Review Ctx Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Review Ctx Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Review Ctx Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active',
  }).select().single();

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Review Ctx QA ${RUN_ID}`,
      slug: `smoke-test-review-ctx-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true, partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'value',
      title_nl: '[SMOKE TEST] Cadeaukaart', title_en: '[SMOKE TEST] Gift card',
      category: 'eat_drink', price_cents: 500, value_cents: 500,
      image_url: 'https://example-cdn.local/smoke-test-gift.jpg', // Part A's own gap: this needs to actually round-trip
      validity_days: 365, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { partner, owner: { partner, profileId: ownerAuth.user.id }, location, gift };
}

async function main() {
  console.log(`\n🧪 TASK 30 — Review context (Part A) + My Gift Detail review field (Part E) — RUN_ID=${RUN_ID}\n`);

  const { owner, location, gift } = await setup();
  const buyer = await createConfirmedCustomer('buyer');

  // ── A real, fully-redeemed instance owned by `buyer`, redeemed via the
  //    real production path so triggerReviewInvite actually fires ─────────
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id,
      location_id: location.id,
      type: 'value',
      buyer_profile_id: buyer.id,
      buyer_email: buyer.email,
      is_gift: false,
      value_cents: 500,
      balance_cents: 500,
      price_paid_cents: 500,
      status: 'delivered',
      delivered_at: new Date().toISOString(),
    })
    .select().single();
  if (instErr) throw new Error(`instance insert: ${instErr.message}`);

  const redeemOutcome = await redeemGiftInstance({
    gift_id_public: giftIdPublic,
    amount_cents: 500,
    locationId: location.id,
    actor: { partnerId: owner.partner.id, actorId: owner.profileId, actorType: 'business_owner' },
  });
  if (redeemOutcome.result !== 'success') throw new Error(`redemption failed: ${JSON.stringify(redeemOutcome)}`);
  await new Promise((r) => setTimeout(r, 500)); // triggerReviewInvite is fire-and-forget

  const { data: reviewRow, error: reviewRowErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('review_token')
    .eq('gift_instance_id', instance.id)
    .maybeSingle();
  if (reviewRowErr) throw reviewRowErr;
  if (!reviewRow?.review_token) throw new Error('no review invite was created for this redeemed instance');
  const reviewToken = reviewRow.review_token;

  // ── Part A: GET /api/lg/reviews/:token includes image_url + used_at ────
  {
    const res = await fetch(`${APP_URL}/api/lg/reviews/${reviewToken}`);
    const body = await res.json();
    check('GET review context → 200', res.status === 200);
    check('GET review context → gift.image_url present', body.gift_instance?.gift?.image_url === gift.image_url, JSON.stringify(body.gift_instance?.gift));
    check('GET review context → used_at is a real, recent timestamp', !!body.used_at && Date.now() - new Date(body.used_at).getTime() < 60_000, body.used_at);
    check('GET review context → no gift_instance_id leaked (internal id, not part of the public contract)', body.gift_instance_id === undefined);
  }

  // ── Part E: GET /api/lg/me/gifts/:instanceId → review: {token, submitted_at: null} before submission ──
  {
    const res = await fetch(`${APP_URL}/api/lg/me/gifts/${instance.id}`, { headers: buyer.authHeader });
    const body = await res.json();
    check('My Gift Detail (redeemed, unreviewed) → 200', res.status === 200);
    check('My Gift Detail → review.review_token matches the real invite token', body.review?.review_token === reviewToken, JSON.stringify(body.review));
    check('My Gift Detail → review.submitted_at is null before submission', body.review?.submitted_at === null);
  }

  // ── Submit the review, then re-check My Gift Detail reflects submitted_at ──
  {
    const submitRes = await fetch(`${APP_URL}/api/lg/reviews/${reviewToken}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overall_rating: 5, would_recommend: true, comment: 'Great!' }),
    });
    check('Submit review → 200', submitRes.status === 200, JSON.stringify(await submitRes.json().catch(() => null)));

    const res = await fetch(`${APP_URL}/api/lg/me/gifts/${instance.id}`, { headers: buyer.authHeader });
    const body = await res.json();
    check('My Gift Detail (redeemed, reviewed) → review.submitted_at is now set', !!body.review?.submitted_at, JSON.stringify(body.review));
  }

  // ── An UNREDEEMED (still-delivered) instance never gets a review lookup at all ──
  {
    const giftIdPublic2 = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    const { data: activeInstance } = await supabaseAdmin.from('gift_instances').insert({
      gift_id_public: giftIdPublic2, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: location.id, type: 'value',
      buyer_profile_id: buyer.id, buyer_email: buyer.email, is_gift: false,
      value_cents: 500, balance_cents: 500, price_paid_cents: 500,
      status: 'delivered', delivered_at: new Date().toISOString(),
    }).select().single();

    const res = await fetch(`${APP_URL}/api/lg/me/gifts/${activeInstance.id}`, { headers: buyer.authHeader });
    const body = await res.json();
    check('My Gift Detail (still active, never redeemed) → review is null', body.review === null, JSON.stringify(body.review));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
