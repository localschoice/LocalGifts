/**
 * TASK 34 — REV-01, real first-time coverage: "Partially redeem Value ->
 * no review request." Confirmed by direct code read that
 * `services/lg.scan.service.js` only calls `triggerReviewInvite()` when
 * `newStatus === GIFT_INSTANCE_STATUS.REDEEMED` (full redemption) — never
 * on the `partially_redeemed` transition — but no existing script
 * exercised this live end to end. `smoke-test-review-context.js`/
 * `smoke-test-review-shape.js` both redeem a Value gift FULLY in one shot;
 * neither tests a genuine partial redemption.
 *
 * Real production path used throughout — `redeemGiftInstance()` imported
 * directly (same technique the review smoke tests already use), not a
 * direct DB write.
 *
 * Usage: node scripts/smoke-test-rev-01-partial-no-review.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const RUN_ID = Date.now();
let pass = 0, fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log('\n🧪 REV-01 — partial Value redemption never triggers a review request\n');

  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] REV-01 Location ${RUN_ID}`,
    slug: `smoke-test-rev01-loc-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'x', description_en: 'x', address: 'x', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (locErr) throw new Error(locErr.message);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] REV-01 Gift', title_en: '[SMOKE TEST] REV-01 Gift',
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'published',
  }).select().single();
  if (giftErr) throw new Error(giftErr.message);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: giftIdPublic,
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: location.id,
    type: 'value',
    buyer_email: `delivered+rev01-${RUN_ID}@resend.dev`,
    is_gift: false,
    value_cents: 5000,
    balance_cents: 5000,
    price_paid_cents: 5000,
    status: 'delivered',
    delivered_at: new Date().toISOString(),
  }).select().single();
  if (instErr) throw new Error(instErr.message);

  // Partial redemption: €20 of €50 — mirrors USE-02's own real scenario.
  const partial = await redeemGiftInstance({
    gift_id_public: giftIdPublic, amount_cents: 2000, locationId: location.id,
    actor: { partnerId: null, actorId: null, actorType: 'business_owner' },
  });
  check('Partial redemption succeeds (€20 of €50)', partial.result === 'success', JSON.stringify(partial));
  check('Instance status is partially_redeemed, not redeemed', partial.instance?.status === 'partially_redeemed' || partial.resulting_status === 'partially_redeemed', JSON.stringify(partial));

  await new Promise((r) => setTimeout(r, 700)); // triggerReviewInvite is fire-and-forget — give it time to NOT fire

  const { data: rowAfterPartial } = await supabaseAdmin.from('gift_reviews').select('review_token').eq('gift_instance_id', instance.id).maybeSingle();
  check('No gift_reviews row exists after a PARTIAL redemption', !rowAfterPartial, JSON.stringify(rowAfterPartial));

  // Now redeem the remaining €30 — full redemption should trigger the review (REV-02's own concern, confirmed as the contrast case).
  const final = await redeemGiftInstance({
    gift_id_public: giftIdPublic, amount_cents: 3000, locationId: location.id,
    actor: { partnerId: null, actorId: null, actorType: 'business_owner' },
  });
  check('Final redemption succeeds (remaining €30)', final.result === 'success', JSON.stringify(final));

  await new Promise((r) => setTimeout(r, 700));
  const { data: rowAfterFull } = await supabaseAdmin.from('gift_reviews').select('review_token').eq('gift_instance_id', instance.id).maybeSingle();
  check('A gift_reviews row now exists after the gift is FULLY redeemed (the contrast case)', !!rowAfterFull, JSON.stringify(rowAfterFull));

  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`  Test data: location=${location.id} gift=${gift.id} instance=${instance.id}\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌', err);
  process.exit(1);
});
