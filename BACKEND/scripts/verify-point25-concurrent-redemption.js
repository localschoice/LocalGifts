/**
 * scripts/verify-point25-concurrent-redemption.js
 *
 * Pre-launch 50-point check #25 — "Double / over / concurrent redemption
 * protection": does the system prevent double redemption, over-balance
 * redemption, reuse of a fully-redeemed Gift, and two near-simultaneous
 * redemptions both succeeding?
 *
 * Real fix under test: redeemGiftInstance (services/lg.scan.service.js) used
 * to be a naive read-then-write (SELECT balance, check in JS, plain UPDATE)
 * — two truly concurrent requests against the same instance could both read
 * the same stale balance and both succeed, the second silently clobbering
 * the first's write instead of compounding it. Fixed with an optimistic-
 * concurrency retry loop whose UPDATE's own WHERE re-asserts the exact
 * status/balance it validated against.
 *
 * This test calls redeemGiftInstance directly (in-process, real Supabase
 * writes) via Promise.all so both requests are genuinely in flight at once,
 * not just fired close together over HTTP.
 *
 * Usage: node scripts/verify-point25-concurrent-redemption.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function makeLocation(tag) {
  const { data: location, error } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point25 ${tag} Biz ${RUN}`, slug: `smoke-point25-${tag}-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point25 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  if (error) throw new Error(`makeLocation: ${error.message}`);
  return location;
}

async function makeGift(location, tag) {
  const { data: gift, error } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Point25 ${tag} Gift`, title_en: `[SMOKE TEST] Point25 ${tag} Gift`,
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, validity_days: 365, status: 'published',
  }).select().single();
  if (error) throw new Error(`makeGift: ${error.message}`);
  return gift;
}

async function makeInstance(gift, location, tag, valueCents) {
  const { data: instance, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: nanoid(12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `point25-${tag}-buyer@example.com`, buyer_name: `Point25 ${tag} Buyer`,
    is_gift: false, delivery_mode: 'now', delivered_at: new Date().toISOString(),
    value_cents: valueCents, balance_cents: valueCents, price_paid_cents: valueCents, status: 'delivered',
    expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
  }).select().single();
  if (error) throw new Error(`makeInstance: ${error.message}`);
  return instance;
}

async function main() {
  console.log('\n🧪 Pre-launch #25 — Double / over / concurrent redemption protection\n');

  // ── Case 1: two truly concurrent redemptions, each within balance alone, but combined they exceed it ──
  console.log('── Case 1: two concurrent €20 redemptions against a €30 balance (only one should fit) ──');
  const loc1 = await makeLocation('concurrent');
  const gift1 = await makeGift(loc1, 'Concurrent');
  const inst1 = await makeInstance(gift1, loc1, 'concurrent', 3000);

  const [r1a, r1b] = await Promise.all([
    redeemGiftInstance({ gift_id_public: inst1.gift_id_public, amount_cents: 2000, locationId: loc1.id, device: 'test-A', actor: null }),
    redeemGiftInstance({ gift_id_public: inst1.gift_id_public, amount_cents: 2000, locationId: loc1.id, device: 'test-B', actor: null }),
  ]);
  const successes1 = [r1a, r1b].filter((r) => r.result === 'success');
  check('Exactly ONE of the two concurrent redemptions succeeds (not both)', successes1.length === 1, JSON.stringify([r1a, r1b]));
  check('The other is rejected with over_balance (not silently lost or double-counted)',
    [r1a, r1b].some((r) => r.result === 'rejected' && r.reason === 'over_balance'), JSON.stringify([r1a, r1b]));

  const { data: afterC1 } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', inst1.id).single();
  check('Final DB balance is exactly 3000-2000=1000, not clobbered/wrong', afterC1.balance_cents === 1000, JSON.stringify(afterC1));

  const { data: redemptions1 } = await supabaseAdmin.from('gift_redemptions').select('result, reject_reason, amount_cents').eq('gift_instance_id', inst1.id);
  const successCount1 = redemptions1.filter((r) => r.result === 'success').length;
  check('Exactly one gift_redemptions row logged as success (audit trail matches reality)', successCount1 === 1, JSON.stringify(redemptions1));

  // ── Case 2: two concurrent redemptions that would exactly exhaust the balance together (legitimate compounding) ──
  console.log('\n── Case 2: two concurrent €15 redemptions against a €30 balance (both legitimately fit, sequenced correctly) ──');
  const loc2 = await makeLocation('exact');
  const gift2 = await makeGift(loc2, 'Exact');
  const inst2 = await makeInstance(gift2, loc2, 'exact', 3000);

  const [r2a, r2b] = await Promise.all([
    redeemGiftInstance({ gift_id_public: inst2.gift_id_public, amount_cents: 1500, locationId: loc2.id, device: 'test-A', actor: null }),
    redeemGiftInstance({ gift_id_public: inst2.gift_id_public, amount_cents: 1500, locationId: loc2.id, device: 'test-B', actor: null }),
  ]);
  check('Both concurrent redemptions succeed when they legitimately fit together', r2a.result === 'success' && r2b.result === 'success', JSON.stringify([r2a, r2b]));

  const { data: afterC2 } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', inst2.id).single();
  check('Final balance is EXACTLY 0 (both amounts correctly compounded, not overwritten)', afterC2.balance_cents === 0, JSON.stringify(afterC2));
  check('Status correctly flips to fully redeemed once both land', afterC2.status === 'redeemed', afterC2.status);

  const { data: redemptions2 } = await supabaseAdmin.from('gift_redemptions').select('result, balance_after_cents').eq('gift_instance_id', inst2.id).order('redeemed_at');
  check('Two success rows logged, both distinct balance_after_cents (1500 and 0)',
    redemptions2.filter((r) => r.result === 'success').length === 2 &&
    new Set(redemptions2.map((r) => r.balance_after_cents)).size === 2,
    JSON.stringify(redemptions2));

  // ── Case 3: reuse of a fully-redeemed gift ──
  console.log('\n── Case 3: reuse of a fully-redeemed gift is rejected ──');
  const r3 = await redeemGiftInstance({ gift_id_public: inst2.gift_id_public, amount_cents: 100, locationId: loc2.id, device: 'test', actor: null });
  check('Redeeming an already-fully-redeemed gift again is rejected (already_redeemed)', r3.result === 'rejected' && r3.reason === 'already_redeemed', JSON.stringify(r3));

  // ── Case 4: five-way concurrent redemption stress — only enough amounts should succeed to exactly exhaust balance ──
  console.log('\n── Case 4: 5 concurrent €10 redemptions against a €30 balance (only 3 should succeed) ──');
  const loc4 = await makeLocation('stress');
  const gift4 = await makeGift(loc4, 'Stress');
  const inst4 = await makeInstance(gift4, loc4, 'stress', 3000);

  const results4 = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      redeemGiftInstance({ gift_id_public: inst4.gift_id_public, amount_cents: 1000, locationId: loc4.id, device: `test-${i}`, actor: null })
    )
  );
  const successes4 = results4.filter((r) => r.result === 'success');
  check('Exactly 3 of 5 concurrent €10 redemptions succeed against a €30 balance', successes4.length === 3, JSON.stringify(results4.map((r) => r.result)));

  const { data: afterC4 } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', inst4.id).single();
  check('Final balance is exactly 0 after the stress test (not negative, not stale)', afterC4.balance_cents === 0, JSON.stringify(afterC4));

  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`Test data (not cleaned up per project convention): locations ${loc1.id}, ${loc2.id}, ${loc4.id}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
