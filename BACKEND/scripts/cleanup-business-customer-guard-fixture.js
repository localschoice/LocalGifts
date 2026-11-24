/**
 * scripts/cleanup-business-customer-guard-fixture.js
 * Deletes the real DB/auth rows setup-business-customer-guard-fixture.js
 * created, per this project's own principle that real database changes
 * (even [SMOKE TEST]-tagged ones from a real Supabase project) get cleaned
 * up when a task's own verification is done, not left to accumulate.
 *
 * Usage: node scripts/cleanup-business-customer-guard-fixture.js /tmp/business-customer-guard-fixture.json
 */
import 'dotenv/config';
import fs from 'fs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const fixturePath = process.argv[2];
if (!fixturePath) {
  console.error('Usage: node scripts/cleanup-business-customer-guard-fixture.js <fixture.json>');
  process.exit(1);
}

const fixtures = JSON.parse(fs.readFileSync(fixturePath, 'utf-8'));

async function main() {
  console.error('Cleaning up business/customer-guard fixture…');

  // Real FK dependency found while cleaning up this exact fixture, not
  // assumed up front — `lg_notification_preferences.partner_id` references
  // `partners.id` with no cascade, so deleting the partner first silently
  // fails (23503) unless this row is cleared first.
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', fixtures.partnerId);

  const steps = [
    ['partners', supabaseAdmin.from('partners').delete().eq('id', fixtures.partnerId)],
    ['profile_roles', supabaseAdmin.from('profile_roles').delete().eq('profile_id', fixtures.profileId)],
    ['profiles', supabaseAdmin.from('profiles').delete().eq('id', fixtures.profileId)],
  ];
  for (const [label, query] of steps) {
    const { error } = await query;
    if (error) throw new Error(`${label}: ${error.message}`);
  }
  const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(fixtures.profileId);
  if (authErr) throw new Error(`auth user: ${authErr.message}`);

  console.error('✅ Cleaned up.');
}

main().catch((err) => {
  console.error('❌ Cleanup failed:', err.message);
  process.exit(1);
});
