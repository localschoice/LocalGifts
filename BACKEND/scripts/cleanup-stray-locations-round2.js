/**
 * scripts/cleanup-stray-locations-round2.js
 * Follow-up: clears partners.onboarding_gift_id pointing at a
 * [SMOKE TEST] gift (safe — the partner row itself stays, this just
 * removes a dangling reference to a gift being deleted), then retries.
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

let locationsDeleted = 0, locationsFailed = 0, giftsDeleted = 0, refsCleared = 0;

async function main() {
  const { data: locations } = await supabaseAdmin.from('locations').select('id, name').ilike('name', '%[SMOKE TEST]%');
  console.log(`Found ${locations.length} remaining smoke-test locations.\n`);

  for (const location of locations) {
    const { data: gifts } = await supabaseAdmin.from('gifts').select('id').eq('location_id', location.id);
    const giftIds = (gifts ?? []).map((g) => g.id);

    for (const giftId of giftIds) {
      const { data: refs } = await supabaseAdmin.from('partners').select('id').eq('onboarding_gift_id', giftId);
      for (const ref of refs ?? []) {
        await supabaseAdmin.from('partners').update({ onboarding_gift_id: null }).eq('id', ref.id);
        refsCleared++;
      }
    }

    if (giftIds.length) {
      const { error } = await supabaseAdmin.from('gifts').delete().in('id', giftIds);
      if (!error) giftsDeleted += giftIds.length;
      else { console.log(`  ❌ gifts under ${location.name}: ${error.message}`); continue; }
    }

    const { error: locErr } = await supabaseAdmin.from('locations').delete().eq('id', location.id);
    if (locErr) { locationsFailed++; console.log(`  ❌ ${location.name}: ${locErr.message}`); }
    else locationsDeleted++;
  }

  console.log('\n── Summary ──');
  console.log(`  partners.onboarding_gift_id cleared: ${refsCleared}`);
  console.log(`  Gifts deleted:     ${giftsDeleted}`);
  console.log(`  Locations deleted: ${locationsDeleted}`);
  console.log(`  Locations failed:  ${locationsFailed}`);
  console.log('\n✅ Done.\n');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
