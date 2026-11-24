/**
 * scripts/cleanup-smoke-test-auth-users.js
 *
 * Direct user follow-up to cleanup-smoke-test-data.js — that script only
 * ever touched `partners`-linked accounts; Supabase Authentication still
 * had ~472 leftover test CUSTOMER accounts (@example.com/@resend.dev)
 * accumulated by every other smoke test across this whole project's
 * history (unified-login, signup, reveal, profile, given/redeem/review
 * flows, etc.) — never partner rows, so the earlier script's own
 * partner-scoped queries never found them.
 *
 * Real fix over the previous script's own mistake: deletes the Supabase
 * AUTH USER first (`auth.admin.deleteUser`), not the `profiles` row
 * directly — `profiles.id` has `ON DELETE CASCADE` from `auth.users`
 * (confirmed in services/account-deletion.service.js:approveDeletionRequest,
 * this project's own real "hard-delete a customer" flow), so deleting the
 * auth user removes the profile automatically. Deleting `profiles` first
 * (the earlier script's mistake) instead runs headfirst into every OTHER
 * table's own FK to `profiles.id` with no cascade defined for this
 * unanticipated bulk-cleanup use case (e.g. `partner_members.invited_by`).
 *
 * Still real, per-row error handling — a handful of these will be blocked
 * by a genuinely unanticipated reference (same class as `partner_members.
 * invited_by` found earlier) and are reported, not silently skipped.
 *
 * Usage: node scripts/cleanup-smoke-test-auth-users.js [--dry-run]
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  console.log(`\n🧹 Smoke-test AUTH USER cleanup${DRY_RUN ? ' (DRY RUN)' : ''}\n`);

  const { data: profiles, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email')
    .or('email.ilike.%@example.com,email.ilike.%@resend.dev');
  if (error) throw error;

  console.log(`Found ${profiles.length} test-domain profile(s).`);
  if (DRY_RUN) {
    profiles.slice(0, 20).forEach((p) => console.log(`  - ${p.name} <${p.email}>`));
    if (profiles.length > 20) console.log(`  ... and ${profiles.length - 20} more`);
    return;
  }

  let deleted = 0;
  const errors = [];

  for (const p of profiles) {
    const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(p.id);
    if (delErr) {
      errors.push({ id: p.id, email: p.email, error: delErr.message });
      continue;
    }
    deleted++;
  }

  console.log(`\n✅ Deleted ${deleted} auth user(s) (cascading to their profile row).`);
  if (errors.length) {
    console.log(`⚠️  ${errors.length} blocked — real, unanticipated references, not silently skipped:`);
    errors.forEach((e) => console.log(`   - ${e.email} (${e.id}): ${e.error}`));
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
