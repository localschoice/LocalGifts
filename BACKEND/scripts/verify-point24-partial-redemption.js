/**
 * scripts/verify-point24-partial-redemption.js
 *
 * Pre-launch 50-point check #24 — "Partial redemption": for Value Gifts,
 * does partial redemption deduct the exact redeemed amount, store the
 * remaining balance, and continue allowing valid redemption until €0?
 *
 * Real end-to-end check against the live backend's real redeemGiftInstance.
 *
 * Usage: node scripts/verify-point24-partial-redemption.js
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

const cleanup = { locations: [], gifts: [], instances: [] };

async function makeLocation(tag) {
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point24 ${tag} Biz ${RUN}`, slug: `smoke-point24-${tag}-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point24 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  cleanup.locations.push(location.id);
  return location;
}

async function makeGift(location, tag) {
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Point24 ${tag} Gift`, title_en: `[SMOKE TEST] Point24 ${tag} Gift`,
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, validity_days: 365, status: 'published',
  }).select().single();
  cleanup.gifts.push(gift.id);
  return gift;
}

async function makeInstance(gift, location, tag, valueCents) {
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: nanoid(12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `point24-${tag}-buyer@example.com`, buyer_name: `Point24 ${tag} Buyer`,
    is_gift: false, delivery_mode: 'now', delivered_at: new Date().toISOString(),
    value_cents: valueCents, balance_cents: valueCents, price_paid_cents: valueCents, status: 'delivered',
    expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
  }).select().single();
  cleanup.instances.push(instance.id);
  return instance;
}

async function main() {
  console.log('\n🧪 Pre-launch #24 — Partial redemption (Value Gifts as a reliable stored balance)\n');

  // ── Scenario A: multiple sequential partial redemptions down to exactly €0 ──
  console.log('── Scenario A: €50 gift, redeemed in 3 partial steps down to exactly €0 ──');
  const locA = await makeLocation('sequence');
  const giftA = await makeGift(locA, 'Sequence');
  const instA = await makeInstance(giftA, locA, 'sequence', 5000);

  const r1 = await redeemGiftInstance({ gift_id_public: instA.gift_id_public, amount_cents: 1500, locationId: locA.id, device: 'test', actor: null });
  check('Redemption 1 (€15 of €50) succeeds', r1.result === 'success', JSON.stringify(r1));
  check('Redemption 1 deducts the EXACT amount (balance = 3500)', r1.instance?.balance_cents === 3500, JSON.stringify(r1.instance));
  check('Redemption 1 leaves it partially_redeemed (still usable)', r1.instance?.status === 'partially_redeemed', r1.instance?.status);

  const { data: afterR1 } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', instA.id).single();
  check('DB persists the exact remaining balance after redemption 1', afterR1.balance_cents === 3500 && afterR1.status === 'partially_redeemed', JSON.stringify(afterR1));

  const r2 = await redeemGiftInstance({ gift_id_public: instA.gift_id_public, amount_cents: 2000, locationId: locA.id, device: 'test', actor: null });
  check('Redemption 2 (another €20) still allowed — continues working while balance > 0', r2.result === 'success', JSON.stringify(r2));
  check('Redemption 2 deducts exactly (balance = 1500)', r2.instance?.balance_cents === 1500, JSON.stringify(r2.instance));
  check('Still partially_redeemed, not terminal', r2.instance?.status === 'partially_redeemed', r2.instance?.status);

  const r3 = await redeemGiftInstance({ gift_id_public: instA.gift_id_public, amount_cents: 1500, locationId: locA.id, device: 'test', actor: null });
  check('Redemption 3 (the exact remaining €15) succeeds', r3.result === 'success', JSON.stringify(r3));
  check('Balance reaches EXACTLY €0', r3.instance?.balance_cents === 0, JSON.stringify(r3.instance));
  check('Status flips to fully redeemed (terminal) once balance hits €0', r3.instance?.status === 'redeemed', r3.instance?.status);

  const r4 = await redeemGiftInstance({ gift_id_public: instA.gift_id_public, amount_cents: 100, locationId: locA.id, device: 'test', actor: null });
  check('A 4th attempt on a fully-redeemed (€0 balance) gift is correctly rejected', r4.result === 'rejected' && r4.reason === 'already_redeemed', JSON.stringify(r4));

  // ── Scenario B: redeeming MORE than the remaining balance is rejected, balance untouched ──
  console.log('\n── Scenario B: attempting to redeem more than the remaining balance ──');
  const locB = await makeLocation('overbalance');
  const giftB = await makeGift(locB, 'Overbalance');
  const instB = await makeInstance(giftB, locB, 'overbalance', 5000);
  await redeemGiftInstance({ gift_id_public: instB.gift_id_public, amount_cents: 4000, locationId: locB.id, device: 'test', actor: null }); // leaves €10 balance

  const overRes = await redeemGiftInstance({ gift_id_public: instB.gift_id_public, amount_cents: 1500, locationId: locB.id, device: 'test', actor: null });
  check('Requesting €15 against a €10 remaining balance is rejected (over_balance)', overRes.result === 'rejected' && overRes.reason === 'over_balance', JSON.stringify(overRes));
  const { data: afterOver } = await supabaseAdmin.from('gift_instances').select('balance_cents').eq('id', instB.id).single();
  check('Balance was NOT touched by the rejected over-balance attempt (still €10)', afterOver.balance_cents === 1000, JSON.stringify(afterOver));

  const exactRes = await redeemGiftInstance({ gift_id_public: instB.gift_id_public, amount_cents: 1000, locationId: locB.id, device: 'test', actor: null });
  check('Redeeming EXACTLY the remaining balance (€10) succeeds', exactRes.result === 'success' && exactRes.instance?.balance_cents === 0, JSON.stringify(exactRes));

  // ── Scenario C: a single redemption for the FULL value in one go ────────
  console.log('\n── Scenario C: full-value single redemption also works (not just multi-step) ──');
  const locC = await makeLocation('fullOneShot');
  const giftC = await makeGift(locC, 'FullOneShot');
  const instC = await makeInstance(giftC, locC, 'fullOneShot', 5000);
  const fullRes = await redeemGiftInstance({ gift_id_public: instC.gift_id_public, amount_cents: 5000, locationId: locC.id, device: 'test', actor: null });
  check('Redeeming the full €50 value in one step succeeds and goes straight to redeemed', fullRes.result === 'success' && fullRes.instance?.status === 'redeemed' && fullRes.instance?.balance_cents === 0, JSON.stringify(fullRes));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  for (const id of cleanup.instances) await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', id);
  for (const id of cleanup.instances) await supabaseAdmin.from('gift_instances').delete().eq('id', id);
  for (const id of cleanup.gifts) await supabaseAdmin.from('gifts').delete().eq('id', id);
  for (const id of cleanup.locations) await supabaseAdmin.from('locations').delete().eq('id', id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
