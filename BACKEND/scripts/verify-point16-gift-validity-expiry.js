/**
 * scripts/verify-point16-gift-validity-expiry.js
 *
 * Pre-launch 50-point check #16 — "Gift validity + expiry": are start
 * dates, validity periods and expiry dates consistently enforced at both
 * purchase and redemption? Can a not-yet-valid or expired Gift never be
 * incorrectly purchased or redeemed?
 *
 * Real end-to-end checks against the live dev backend + real DB rows
 * (calling the actual service functions directly, same technique already
 * used for points 5/8/15's own backend-logic verification).
 *
 * Usage: node scripts/verify-point16-gift-validity-expiry.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getPurchasableGift } from '../services/lg.checkout.service.js';
import { redeemGiftInstance, getGiftInstanceForScan } from '../services/lg.scan.service.js';

const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const cleanupIds = { locations: [], gifts: [], instances: [] };

async function makeLocation(tag) {
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point16 ${tag} Biz ${RUN}`, slug: `smoke-point16-${tag}-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point16 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  cleanupIds.locations.push(location.id);
  return location;
}

async function makeGift(location, tag, overrides = {}) {
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Point16 ${tag} Gift`, title_en: `[SMOKE TEST] Point16 ${tag} Gift`,
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, validity_days: 365, status: 'published', ...overrides,
  }).select().single();
  cleanupIds.gifts.push(gift.id);
  return gift;
}

async function makeInstance(gift, location, tag, overrides = {}) {
  const { data: instance } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: nanoid(12), secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `point16-${tag}-buyer@example.com`, buyer_name: `Point16 ${tag} Buyer`,
    is_gift: true, recipient_email: `point16-${tag}-recipient@example.com`, recipient_name: `Point16 ${tag} Recipient`,
    delivery_mode: 'now', delivered_at: new Date().toISOString(), value_cents: 2500, balance_cents: 2500, price_paid_cents: 2500,
    status: 'delivered', ...overrides,
  }).select().single();
  cleanupIds.instances.push(instance.id);
  return instance;
}

async function main() {
  console.log('\n🧪 Pre-launch #16 — Gift validity + expiry\n');

  // ── PURCHASE side: an expired gift template can never be purchased ──────
  console.log('── Purchase: an expired Gift template (past end_date) is never purchasable ──');
  const locA = await makeLocation('expiredTemplate');
  const yesterday = new Date(Date.now() - 86400000).toISOString();
  const expiredGift = await makeGift(locA, 'ExpiredTemplate', { end_date: yesterday });
  const purchasable1 = await getPurchasableGift(expiredGift.id);
  check('getPurchasableGift returns null for a Gift past its end_date (cannot be bought)', purchasable1 === null, JSON.stringify(purchasable1));

  const tomorrow = new Date(Date.now() + 86400000).toISOString();
  const validGift = await makeGift(locA, 'ValidTemplate', { end_date: tomorrow });
  const purchasable2 = await getPurchasableGift(validGift.id);
  check('getPurchasableGift returns the real gift for one still within its end_date', purchasable2?.id === validGift.id, JSON.stringify(purchasable2));

  // ── REDEMPTION side: an expired instance can never be redeemed ──────────
  console.log('\n── Redemption: an EXPIRED gift_instance is rejected, live-computed not just trusted ──');
  const locB = await makeLocation('expiredInstance');
  const giftB = await makeGift(locB, 'ExpiredInstance');
  // Deliberately stored status='delivered' (stale) with a real PAST
  // expires_at — proves the live computation, not a trusted stored 'expired' status.
  const expiredInstance = await makeInstance(giftB, locB, 'expiredInstance', { expires_at: new Date(Date.now() - 3600000).toISOString() });
  const expiredResult = await redeemGiftInstance({ gift_id_public: expiredInstance.gift_id_public, amount_cents: 1000, locationId: locB.id, device: 'test', actor: null });
  check('Redeeming a genuinely expired instance is rejected (reason=expired), even though its stored status is still "delivered"',
    expiredResult.result === 'rejected' && expiredResult.reason === 'expired', JSON.stringify(expiredResult));
  const { data: expiredAfter } = await supabaseAdmin.from('gift_instances').select('balance_cents').eq('id', expiredInstance.id).maybeSingle();
  check('DB confirms balance was NOT touched by the rejected redemption', expiredAfter?.balance_cents === 2500, JSON.stringify(expiredAfter));

  // ── REDEMPTION side: the real bug found and fixed — a SCHEDULED, not-yet-delivered instance ──
  console.log('\n── Redemption: a SCHEDULED (not-yet-delivered) gift is rejected — THE REAL BUG FOUND AND FIXED ──');
  const locC = await makeLocation('scheduled');
  const giftC = await makeGift(locC, 'Scheduled');
  const scheduledInstance = await makeInstance(giftC, locC, 'scheduled', {
    delivery_mode: 'scheduled', delivered_at: null, status: 'scheduled', expires_at: null,
    scheduled_at: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  const scheduledCheck = await getGiftInstanceForScan(scheduledInstance.gift_id_public);
  check('getGiftInstanceForScan computes live_eligibility=not_yet_delivered for a scheduled instance', scheduledCheck?.live_eligibility === 'not_yet_delivered', JSON.stringify(scheduledCheck?.live_eligibility));

  const scheduledResult = await redeemGiftInstance({ gift_id_public: scheduledInstance.gift_id_public, amount_cents: 1000, locationId: locC.id, device: 'test', actor: null });
  check('[THE FIX] Redeeming a scheduled, not-yet-delivered gift is now REJECTED (reason=not_yet_delivered)',
    scheduledResult.result === 'rejected' && scheduledResult.reason === 'not_yet_delivered', JSON.stringify(scheduledResult));
  const { data: scheduledAfter } = await supabaseAdmin.from('gift_instances').select('status, balance_cents').eq('id', scheduledInstance.id).maybeSingle();
  check('DB confirms the scheduled instance is STILL untouched (status=scheduled, full balance)',
    scheduledAfter?.status === 'scheduled' && scheduledAfter?.balance_cents === 2500, JSON.stringify(scheduledAfter));

  // ── Sanity: a genuinely valid, delivered, non-expired instance still redeems fine ──
  console.log('\n── Sanity: a genuinely valid instance still redeems normally (the fix is not overly broad) ──');
  const locD = await makeLocation('valid');
  const giftD = await makeGift(locD, 'Valid');
  const validInstance = await makeInstance(giftD, locD, 'valid', { expires_at: tomorrow });
  const validResult = await redeemGiftInstance({ gift_id_public: validInstance.gift_id_public, amount_cents: 1000, locationId: locD.id, device: 'test', actor: null });
  check('A real, valid, delivered, non-expired gift instance redeems successfully', validResult.result === 'success', JSON.stringify(validResult));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  for (const id of cleanupIds.instances) await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', id);
  for (const id of cleanupIds.instances) await supabaseAdmin.from('gift_instances').delete().eq('id', id);
  for (const id of cleanupIds.gifts) await supabaseAdmin.from('gifts').delete().eq('id', id);
  for (const id of cleanupIds.locations) await supabaseAdmin.from('locations').delete().eq('id', id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
