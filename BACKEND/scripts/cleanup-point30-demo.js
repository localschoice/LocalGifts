/**
 * scripts/cleanup-point30-demo.js
 * Usage: node scripts/cleanup-point30-demo.js <paymentRowId> <intentId> <giftId> <locationId> <partnerId> <adminEmail>
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

async function main() {
  const [paymentRowId, intentId, giftId, locationId, partnerId, adminEmail] = process.argv.slice(2);
  if (!paymentRowId) throw new Error('Usage: node scripts/cleanup-point30-demo.js <paymentRowId> <intentId> <giftId> <locationId> <partnerId> <adminEmail>');

  console.log('Cleaning up point 30 demo…');
  await supabaseAdmin.from('gift_instances').delete().eq('payment_id', paymentRowId);
  await supabaseAdmin.from('payments').delete().eq('id', paymentRowId);
  if (intentId) await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', intentId);
  if (giftId) await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  if (locationId) await supabaseAdmin.from('locations').delete().eq('id', locationId);
  if (partnerId) {
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (error) console.log(`  (partner still referenced by its own immutable audit trail: ${error.message} — left in place, tagged [SMOKE TEST])`);
  }
  if (adminEmail) {
    const { error } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
    if (error) console.log(`  (admin account still referenced: ${error.message} — left in place, tagged [SMOKE TEST])`);
  }
  console.log('✅ Cleaned up.');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
