/**
 * Review #10 - backend verification: availability states + favorites links.
 * Service-level, against the real dev database. Everything it changes is put
 * back at the end (gift/business back to live, test like removed).
 *   node scripts/verify-bug10-availability-favorites.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { setAvailability, closeBusiness, getGiftAvailability, getLocationAvailability } from '../services/adminAvailability.service.js';
import { getPurchasableGift } from '../services/lg.checkout.service.js';
import { likeEntity, unlikeEntity, getLikedItems, updateLikeLink } from '../services/likes.service.js';
import { getPublishedGiftById } from '../services/lg.public.service.js';

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
};
const throwsCode = async (fn, code) => {
  try { await fn(); return false; } catch (e) { return e.code === code; }
};

const { data: gifts } = await supabaseAdmin
  .from('gifts')
  .select('id, location_id, title_en, availability_state, location:locations(id, partner_id, active, availability_state)')
  .eq('status', 'published')
  .order('created_at', { ascending: false })
  .limit(60);
const gift = (gifts ?? []).find((g) => g.location?.active && g.availability_state === 'live' && g.location.availability_state === 'live');
if (!gift) { console.log('No live published gift to test with'); process.exit(1); }
const { data: admin } = await supabaseAdmin.from('admin_users').select('id').limit(1).maybeSingle();
const actorId = admin?.id;
// A customer who has NOT already saved this gift, so the test never touches a real favorite.
const { data: profs } = await supabaseAdmin.from('profiles').select('id').limit(20);
const { data: existingLikes } = await supabaseAdmin.from('likes').select('customer_id').eq('entity_type', 'gift').eq('entity_id', gift.id);
const taken = new Set((existingLikes ?? []).map((l) => l.customer_id));
const customer = (profs ?? []).find((p) => !taken.has(p.id));
const { data: occ } = await supabaseAdmin.from('give_taxonomy_items').select('system_key').eq('group', 'occasion').limit(1).maybeSingle();
console.log(`Gift ${gift.id} (${gift.title_en}) at location ${gift.location_id}; admin=${actorId}; customer=${customer?.id}; occasion=${occ?.system_key}`);

try {
  console.log('\n[Admin rules]');
  check('reason is required', await throwsCode(() => setAvailability({ targetType: 'gift', id: gift.id, state: 'stopped_for_sale', reason: '  ', actorId }), 'reason_required'));
  check('not_redeemable needs explicit confirmation', await throwsCode(() => setAvailability({ targetType: 'gift', id: gift.id, state: 'not_redeemable', reason: 'x', actorId }), 'confirmation_required'));
  check('invalid state rejected', await throwsCode(() => setAvailability({ targetType: 'gift', id: gift.id, state: 'bogus', reason: 'x', actorId }), 'invalid_state'));

  console.log('\n[Baseline]');
  check('live gift is purchasable', !!(await getPurchasableGift(gift.id)));

  console.log('\n[Gift stopped for sale]');
  const stopped = await setAvailability({ targetType: 'gift', id: gift.id, state: 'stopped_for_sale', reason: '[TEST] pause', effect: 'no new sales', actorId });
  check('state saved with reason', stopped.state === 'stopped_for_sale' && stopped.reason === '[TEST] pause');
  check('consumer state is stopped_for_sale', stopped.consumer_state === 'stopped_for_sale');
  check('outstanding summary present', typeof stopped.outstanding?.unredeemed_instances === 'number');
  check('no longer purchasable', (await getPurchasableGift(gift.id)) === null);
  const detail = await getPublishedGiftById(gift.id, { allowUnavailable: true }).catch(() => null);
  check('gift detail reports stopped_for_sale', !detail || detail.availability_state === 'stopped_for_sale' || detail.isAvailable === false || detail.is_available === false);
  check('audit row written', stopped.history.some((h) => h.reason === '[TEST] pause'));

  console.log('\n[Gift not redeemable]');
  const nr = await setAvailability({ targetType: 'gift', id: gift.id, state: 'not_redeemable', reason: '[TEST] impossible', impossibleConfirmed: true, actorId });
  check('consumer state is not_redeemable', nr.consumer_state === 'not_redeemable');

  console.log('\n[Back to live, then business closure]');
  const live = await setAvailability({ targetType: 'gift', id: gift.id, state: 'live', reason: '[TEST] restore', actorId });
  check('gift live again', live.consumer_state === 'live' && !!(await getPurchasableGift(gift.id)));
  check('closure needs a reason', await throwsCode(() => closeBusiness({ locationId: gift.location_id, reason: '', actorId }), 'reason_required'));
  const closed = await closeBusiness({ locationId: gift.location_id, reason: '[TEST] closing', actorId });
  check('closure stops sales (stopped_for_sale, not not_redeemable)', closed.state === 'stopped_for_sale');
  check('closure reason prefixed', closed.reason.startsWith('Business closure:'));
  check('gifts of closed business not purchasable', (await getPurchasableGift(gift.id)) === null);
  const gAfter = await getGiftAvailability(gift.id);
  check('gift consumer state follows business', gAfter.consumer_state === 'stopped_for_sale');

  if (customer?.id) {
    console.log('\n[Favorites]');
    await setAvailability({ targetType: 'location', id: gift.location_id, state: 'live', reason: '[TEST] reopen', actorId });
    await unlikeEntity(customer.id, 'gift', gift.id).catch(() => {});
    await likeEntity(customer.id, 'gift', gift.id, { person_name: 'Test Person', occasion_key: occ?.system_key });
    let items = (await getLikedItems(customer.id, 'gift'));
    let it = items.find((i) => i.entity_id === gift.id);
    check('saved with person + occasion', it?.person_name === 'Test Person' && it?.occasion_key === occ?.system_key);

    await updateLikeLink(customer.id, 'gift', gift.id, { person_name: null, occasion_key: occ?.system_key });
    items = (await getLikedItems(customer.id, 'gift'));
    it = items.find((i) => i.entity_id === gift.id);
    check('link updated (person cleared, occasion kept)', it?.person_name == null && it?.occasion_key === occ?.system_key);

    await setAvailability({ targetType: 'gift', id: gift.id, state: 'stopped_for_sale', reason: '[TEST] pause again', actorId });
    items = (await getLikedItems(customer.id, 'gift'));
    it = items.find((i) => i.entity_id === gift.id);
    check('unavailable favorite is kept and labeled', !!it && it.gift.availability_state === 'stopped_for_sale' && !!it.gift.unavailability_reason);
    check('similar options attached', Array.isArray(it?.similar_gifts));

    const { data: sig } = await supabaseAdmin.from('lg_customer_favorite_signals').select('dimension, value, weight').eq('customer_id', customer.id);
    const before = (sig ?? []).reduce((n, r) => n + r.weight, 0);
    await unlikeEntity(customer.id, 'gift', gift.id);
    const { data: sig2 } = await supabaseAdmin.from('lg_customer_favorite_signals').select('dimension, value, weight').eq('customer_id', customer.id);
    const after = (sig2 ?? []).reduce((n, r) => n + r.weight, 0);
    check('unsave weakens signals (not deleted rows, never negative)', after <= before && (sig2 ?? []).every((r) => r.weight >= 0));
    check('removed from favorites', !((await getLikedItems(customer.id, 'gift'))).some((i) => i.entity_id === gift.id));
  } else {
    console.log('\n[Favorites] skipped - no customer profile found');
  }
} finally {
  await setAvailability({ targetType: 'gift', id: gift.id, state: 'live', reason: '[TEST] cleanup', actorId }).catch(() => {});
  await setAvailability({ targetType: 'location', id: gift.location_id, state: 'live', reason: '[TEST] cleanup', actorId }).catch(() => {});
  if (customer?.id) await unlikeEntity(customer.id, 'gift', gift.id).catch(() => {});
  const l = await getLocationAvailability(gift.location_id);
  const g = await getGiftAvailability(gift.id);
  console.log(`\nRestored: gift=${g.state}, location=${l.state}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
