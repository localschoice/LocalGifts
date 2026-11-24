/**
 * scripts/cleanup-loadtest-data.js
 *
 * Cleans up everything the client-requested load test wrote to the real
 * production DB: ~3.7k lg_checkout_intents rows (buyer_email like
 * 'loadtest+%'), the seeded [SMOKE TEST] LoadTest location/gift/gift
 * instances (now all consumed — 1 check fixture + 29 real redemptions),
 * and the redeem_pins row created to authorize the real redemption batch.
 */
import 'dotenv/config';
import fs from 'fs';
import supabaseAdmin from '../config/supabaseAdmin.js';

async function main() {
  console.log('🧹 Cleaning up load-test data from production...\n');

  // 1. Checkout intents created by the checkout_qr scenario.
  let deletedIntents = 0;
  while (true) {
    const { data, error } = await supabaseAdmin
      .from('lg_checkout_intents')
      .select('id')
      .ilike('buyer_email', 'loadtest+%')
      .limit(200);
    if (error) throw error;
    if (!data.length) break;
    const { error: delErr } = await supabaseAdmin.from('lg_checkout_intents').delete().in('id', data.map((r) => r.id));
    if (delErr) throw delErr;
    deletedIntents += data.length;
    console.log(`  deleted ${deletedIntents} checkout intents so far...`);
  }
  console.log(`✅ Checkout intents deleted: ${deletedIntents}`);

  // 2. Seeded fixtures (location, gift, gift_instances, gift_redemptions, redeem_pins).
  const fixturesPath = new URL('./.loadtest-fixtures.json', import.meta.url);
  if (fs.existsSync(fixturesPath)) {
    const fixtures = JSON.parse(fs.readFileSync(fixturesPath, 'utf8'));

    const { data: instances } = await supabaseAdmin.from('gift_instances').select('id').eq('location_id', fixtures.locationId);
    const instanceIds = (instances ?? []).map((i) => i.id);
    if (instanceIds.length) {
      await supabaseAdmin.from('gift_redemptions').delete().in('gift_instance_id', instanceIds);
      const { error } = await supabaseAdmin.from('gift_instances').delete().in('id', instanceIds);
      if (error) throw error;
      console.log(`✅ Gift instances deleted: ${instanceIds.length}`);
    }

    const { error: pinErr } = await supabaseAdmin.from('redeem_pins').delete().eq('location_id', fixtures.locationId);
    if (pinErr) console.log(`  (redeem_pins cleanup: ${pinErr.message})`);
    else console.log('✅ Redeem PIN deleted');

    const { error: giftErr } = await supabaseAdmin.from('gifts').delete().eq('id', fixtures.giftTemplateId);
    if (giftErr) throw giftErr;
    console.log('✅ Gift template deleted');

    const { error: locErr } = await supabaseAdmin.from('locations').delete().eq('id', fixtures.locationId);
    if (locErr) throw locErr;
    console.log('✅ Location deleted');

    fs.unlinkSync(fixturesPath);
    console.log('✅ Fixtures file removed');
  } else {
    console.log('  (no .loadtest-fixtures.json found — skipping fixture cleanup)');
  }

  console.log('\n✅ Cleanup complete.\n');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
