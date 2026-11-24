/**
 * scripts/setup-review-playwright-fixtures.js
 *
 * TASK 30 — creates real, live fixtures for the Playwright-driven frontend
 * verification (`local-gifts/scripts/verify-review-flow.mjs`), same pattern
 * as the prior tasks' own setup scripts. Two real, fully-redeemed instances
 * (via the real production redeem path, so real gift_reviews invite rows
 * exist) owned by the same signed-in customer:
 *   - `instanceA`: left unsubmitted — the full submit → recap → Part E flow.
 *   - `instanceB`: left unsubmitted — the >250-char client-block-only check
 *     (kept separate so it isn't consumed by instanceA's own submission).
 *
 * Usage: NOT `| tail -1` — `redeemGiftInstance()`'s own merchant-notification
 * email send is a genuine fire-and-forget promise that can still be
 * in-flight when this script's own JSON line prints, and Node keeps the
 * process alive until it resolves; confirmed live that its own log line can
 * land AFTER the JSON one, making `tail -1` grab the wrong line. Grep for
 * the one line that's actually JSON instead:
 *   cd BACKEND && node scripts/setup-review-playwright-fixtures.js 2>/dev/null | grep -m1 '^{' > /tmp/review-fixtures.json
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-review-pw-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setup() {
  const ownerEmail = `delivered+lg-review-pw-partnerowner-${RUN_ID}@resend.dev`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Review PW Owner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Review PW Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Review PW Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active',
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Review PW QA ${RUN_ID}`,
    slug: `smoke-test-review-pw-qa-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie.', description_en: 'Test location.',
    address: 'Test Street 1', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'offer',
    title_nl: '[SMOKE TEST] Diner voor Twee', title_en: '[SMOKE TEST] Dinner for Two',
    category: 'eat_drink', price_cents: 6900, offer_conditions_en: 'For 2 people.',
    image_url: 'https://images.example-cdn.local/smoke-test-review-gift.jpg',
    validity_days: 90, status: 'published',
  }).select().single();

  return { owner: { partner, profileId: ownerAuth.user.id }, location, gift };
}

async function redeemAndGetReviewToken(gift, location, owner, buyerId, buyerEmail) {
  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic,
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'offer',
    buyer_profile_id: buyerId, buyer_email: buyerEmail, is_gift: false,
    price_paid_cents: gift.price_cents,
    status: 'delivered', delivered_at: new Date().toISOString(),
  }).select().single();
  if (error) throw new Error(`instance insert: ${error.message}`);

  const outcome = await redeemGiftInstance({
    gift_id_public: giftIdPublic,
    locationId: location.id,
    actor: { partnerId: owner.partner.id, actorId: owner.profileId, actorType: 'business_owner' },
  });
  if (outcome.result !== 'success') throw new Error(`redemption failed: ${JSON.stringify(outcome)}`);
  await new Promise((r) => setTimeout(r, 500));

  const { data: review } = await supabaseAdmin.from('gift_reviews').select('review_token').eq('gift_instance_id', instance.id).maybeSingle();
  if (!review?.review_token) throw new Error('no review invite created');

  return { instanceId: instance.id, reviewToken: review.review_token };
}

async function main() {
  const { owner, location, gift } = await setup();
  const customer = await createConfirmedCustomer('customer');

  const a = await redeemAndGetReviewToken(gift, location, owner, customer.id, customer.email);
  const b = await redeemAndGetReviewToken(gift, location, owner, customer.id, customer.email);

  console.log(JSON.stringify({
    customer: { email: customer.email, password: customer.password },
    instanceA: a,
    instanceB: b,
  }));
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
