/**
 * scripts/cleanup-point46-responsive-fixture.js
 * Usage: node scripts/cleanup-point46-responsive-fixture.js <fixture.json path>
 */
import 'dotenv/config';
import { readFileSync } from 'fs';
import supabaseAdmin from '../config/supabaseAdmin.js';

async function main() {
  const path = process.argv[2];
  if (!path) throw new Error('Usage: node scripts/cleanup-point46-responsive-fixture.js <fixture.json path>');
  const f = JSON.parse(readFileSync(path, 'utf8'));

  console.log('Cleaning up point 46 fixture…');
  await supabaseAdmin.from('gifts').delete().eq('id', f.giftId);
  await supabaseAdmin.from('locations').delete().eq('id', f.locationId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', f.partnerId);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', f.partnerId);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', f.profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', f.profileId);
    await supabaseAdmin.auth.admin.deleteUser(f.profileId);
  }
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', f.admin.email);
  if (adminDelErr) console.log(`  (admin account still referenced: ${adminDelErr.message} — left in place, tagged [SMOKE TEST])`);
  console.log('✅ Cleaned up.');
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
