/**
 * scripts/verify-give-engine-candidates.mjs
 *
 * Give (track 01) — TASK 2 supplementary sanity check (not the required
 * 30-test acceptance evidence, which lives in
 * __tests__/lg.give.service.test.js and needs no DB). This script exercises
 * the NEW, DB-reading half of this task — fetchGiveCandidateGifts() and
 * getInventoryVersion() — against the real live Supabase project, since
 * those two functions have no Python reference-logic equivalent to port a
 * test from and are the highest-risk new code in this task.
 *
 * Creates one real, tagged, temporary Gift + Give mapping, confirms it
 * shows up correctly shaped in fetchGiveCandidateGifts() (matching_complete,
 * category_active, gift_live all true), confirms an UNMAPPED gift reports
 * matching_complete=false, confirms getInventoryVersion() changes after the
 * mapping is created, then deletes everything it created.
 *
 * Usage: node scripts/verify-give-engine-candidates.mjs
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchGiveCandidateGifts, getInventoryVersion } from '../services/lg.give.service.js';

const RUN_ID = Date.now();
let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) {
    pass += 1;
    console.log(`  ✅ ${label}`);
  } else {
    fail += 1;
    console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

const created = { locationId: null, giftId: null };

async function main() {
  console.log(`\n=== Give engine candidate-assembly sanity check (RUN_ID=${RUN_ID}) ===\n`);

  // A real, published, active-location gift to map.
  const { data: location } = await supabaseAdmin
    .from('locations')
    .select('id, active, coordinates')
    .eq('active', true)
    .not('coordinates', 'is', null)
    .limit(1)
    .single();
  check('found a real active location with coordinates to use', !!location, 'none found — cannot proceed');
  if (!location) throw new Error('no usable location found');
  created.locationId = location.id;

  const { data: newGift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id,
      type: 'value',
      title_nl: `[SMOKE TEST] Give engine ${RUN_ID}`,
      title_en: `[SMOKE TEST] Give engine ${RUN_ID}`,
      category: 'eat_drink',
      price_cents: 3000,
      value_cents: 3000,
      status: 'published',
    })
    .select()
    .single();
  check('smoke-test gift created', !giftErr && !!newGift, giftErr?.message);
  created.giftId = newGift?.id;

  const versionBeforeMapping = await getInventoryVersion();

  // Before mapping: candidate row should exist with matching_complete=false.
  let candidates = await fetchGiveCandidateGifts({});
  let row = candidates.find((c) => c.gift_id === created.giftId);
  check('unmapped gift appears as a candidate row', !!row);
  check('unmapped gift has matching_complete=false', row?.matching_complete === false);
  check('unmapped gift has category=null', row?.category === null);
  check('unmapped gift has gift_live=true (status=published)', row?.gift_live === true);
  check('unmapped gift has business_live=true (location active)', row?.business_live === true);

  // Map it to the real seeded food_drink category (TASK 1).
  const { data: foodDrink } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id')
    .eq('system_key', 'food_drink')
    .single();
  const { error: mapErr } = await supabaseAdmin
    .from('gift_give_category')
    .insert({ gift_id: created.giftId, category_id: foodDrink.id });
  check('gift → food_drink category mapping created', !mapErr, mapErr?.message);

  const versionAfterMapping = await getInventoryVersion();
  check('getInventoryVersion() changes after a mapping is added', versionAfterMapping !== versionBeforeMapping, `before=${versionBeforeMapping} after=${versionAfterMapping}`);

  candidates = await fetchGiveCandidateGifts({});
  row = candidates.find((c) => c.gift_id === created.giftId);
  check('mapped gift now has matching_complete=true', row?.matching_complete === true);
  check('mapped gift now has category=food_drink id', row?.category === foodDrink.id);
  check('mapped gift now has category_active=true', row?.category_active === true);
  check('mapped gift price_cents matches (3000)', row?.price_cents === 3000);

  // Deactivate the category, confirm category_active flips to false.
  const { error: deactivateErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .update({ active: false })
    .eq('id', foodDrink.id);
  check('food_drink category deactivated (temporarily, for this check)', !deactivateErr, deactivateErr?.message);

  candidates = await fetchGiveCandidateGifts({});
  row = candidates.find((c) => c.gift_id === created.giftId);
  check('after category deactivation, category_active=false for the mapped gift', row?.category_active === false);

  // Restore.
  await supabaseAdmin.from('give_taxonomy_items').update({ active: true }).eq('id', foodDrink.id);
  const { data: restored } = await supabaseAdmin.from('give_taxonomy_items').select('active').eq('id', foodDrink.id).single();
  check('food_drink category re-activated (cleanup)', restored?.active === true);

  console.log('\nCleaning up test data...');
  if (created.giftId) {
    await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', created.giftId);
    await supabaseAdmin.from('gifts').delete().eq('id', created.giftId);
  }
  console.log('Cleanup done.');

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Script crashed:', err);
  // Best-effort cleanup even on crash.
  if (created.giftId) {
    await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', created.giftId).then(() => {});
    await supabaseAdmin.from('gifts').delete().eq('id', created.giftId).then(() => {});
  }
  process.exit(1);
});
