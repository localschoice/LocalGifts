/**
 * scripts/cleanup-stray-smoke-test-locations.js
 *
 * Follow-up to cleanup-all-smoke-test-data.js: that script walked
 * partner-by-partner, but several test scripts throughout this project's
 * history created a [SMOKE TEST] location with NO partner_id at all (bare
 * Discover/Give test fixtures), or with a partner whose OWN name wasn't
 * tagged — so the partner-driven sweep never reached them. This sweeps
 * every remaining [SMOKE TEST] location directly, deleting the same real
 * dependency chain (gift_instances and everything under them, then gifts,
 * then the location itself), regardless of whether it has a partner.
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

let locationsDeleted = 0, locationsFailed = 0;
let giftsDeleted = 0, instancesDeleted = 0;

async function main() {
  console.log('🧹 Cleaning up remaining stray [SMOKE TEST] locations...\n');

  const { data: locations } = await supabaseAdmin.from('locations').select('id, name').ilike('name', '%[SMOKE TEST]%');
  console.log(`Found ${locations.length} remaining smoke-test locations.\n`);

  for (const location of locations) {
    const { data: gifts } = await supabaseAdmin.from('gifts').select('id').eq('location_id', location.id);
    const giftIds = (gifts ?? []).map((g) => g.id);

    const { data: instances } = await supabaseAdmin.from('gift_instances').select('id').eq('location_id', location.id);
    const instanceIds = (instances ?? []).map((i) => i.id);

    for (const id of instanceIds) {
      await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', id);
      await supabaseAdmin.from('gift_reviews').delete().eq('gift_instance_id', id);
      await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('gift_instance_id', id);
      const { data: pay } = await supabaseAdmin.from('payments').select('id, checkout_intent_id').eq('gift_instance_id', id);
      for (const p of pay ?? []) {
        await supabaseAdmin.from('payments').delete().eq('id', p.id);
        if (p.checkout_intent_id) await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', p.checkout_intent_id);
      }
    }
    if (instanceIds.length) {
      const { error } = await supabaseAdmin.from('gift_instances').delete().in('id', instanceIds);
      if (!error) instancesDeleted += instanceIds.length;
    }

    for (const giftId of giftIds) {
      const { data: intents } = await supabaseAdmin.from('lg_checkout_intents').select('id').eq('gift_template_id', giftId);
      for (const it of intents ?? []) {
        await supabaseAdmin.from('payments').delete().eq('checkout_intent_id', it.id);
        await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', it.id);
      }
    }
    if (giftIds.length) {
      const { error } = await supabaseAdmin.from('gifts').delete().in('id', giftIds);
      if (!error) giftsDeleted += giftIds.length;
    }

    const { error: locErr } = await supabaseAdmin.from('locations').delete().eq('id', location.id);
    if (locErr) {
      locationsFailed++;
      console.log(`  ❌ ${location.name}: ${locErr.message}`);
    } else {
      locationsDeleted++;
    }
  }

  console.log('\n── Summary ──');
  console.log(`  Locations deleted: ${locationsDeleted}`);
  console.log(`  Locations failed:  ${locationsFailed}`);
  console.log(`  Gifts deleted:     ${giftsDeleted}`);
  console.log(`  Gift instances deleted: ${instancesDeleted}`);
  console.log('\n✅ Done.\n');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
