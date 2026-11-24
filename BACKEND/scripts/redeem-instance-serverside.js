/**
 * scripts/redeem-instance-serverside.js
 *
 * TASK 27 verification helper ONLY — simulates staff redeeming a Value gift
 * instance on their own device, for the Playwright-driven "does the Use
 * screen's balance actually refresh live" check
 * (local-gifts/scripts/verify-mygifts-flow.mjs). Deliberately a direct DB
 * write (not a call through `redeemGiftInstance`) — this script's whole
 * point is to act as an EXTERNAL actor (staff, a different device) making
 * a change the customer app itself never causes; it is not testing the
 * redemption logic itself (that's `services/lg.scan.service.js`'s own
 * concern, exercised elsewhere).
 *
 * Usage: node scripts/redeem-instance-serverside.js <gift_instance_id> [amount_cents=2000]
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const instanceId = process.argv[2];
const amountCents = Number(process.argv[3] ?? 2000);
if (!instanceId) {
  console.error('Usage: node scripts/redeem-instance-serverside.js <gift_instance_id> [amount_cents]');
  process.exit(1);
}

async function main() {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, location_id, balance_cents')
    .eq('id', instanceId)
    .single();
  if (error) throw error;

  const balanceAfter = instance.balance_cents - amountCents;
  const newStatus = balanceAfter > 0 ? 'partially_redeemed' : 'redeemed';

  const { error: updateErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ status: newStatus, balance_cents: balanceAfter })
    .eq('id', instanceId);
  if (updateErr) throw updateErr;

  const { error: ledgerErr } = await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: instanceId, location_id: instance.location_id, result: 'success',
    redeemed_at: new Date().toISOString(), amount_cents: amountCents,
    balance_before_cents: instance.balance_cents, balance_after_cents: balanceAfter,
  });
  if (ledgerErr) throw ledgerErr;

  console.log(JSON.stringify({ status: newStatus, balance_after_cents: balanceAfter }));
}

main().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
