/**
 * scripts/setup-onboarding-admin-mobile-fixture.js
 *
 * Onboarding Admin (Tracks 03+04) TASK 7 — mobile/narrow-viewport pass over
 * this track's own new routes (`/admin/onboarding`, `/admin/onboarding/:id`,
 * the extended `/admin/lg` gift-reviews tab). Same fixture-handoff split
 * Give Admin's own TASK 6 established (`setup-give-admin-taxonomy-ui-fixture.js`)
 * — this BACKEND-side script (has bcrypt) creates a real admin_users row and
 * prints credentials as JSON; `local-gifts/scripts/verify-onboarding-admin-mobile.mjs`
 * (has playwright) reads them and never needs bcrypt itself.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-onboarding-admin-mobile-fixture.js 2>/dev/null | tail -1 > /tmp/onboarding-admin-mobile-fixture.json
 *   cd local-gifts && node scripts/verify-onboarding-admin-mobile.mjs /tmp/onboarding-admin-mobile-fixture.json [partnerId]
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const email = `onboarding-admin-mobile-smoketest-${RUN_ID}@example.com`;
const password = `SmokeTest!${RUN_ID}`;

async function main() {
  console.error('Setting up TASK 7 Onboarding Admin mobile-check fixture…');
  const passwordHash = await bcrypt.hash(password, 10);
  const { data: adminUser, error } = await supabaseAdmin
    .from('admin_users')
    .insert({ email, password_hash: passwordHash })
    .select()
    .single();
  if (error) throw new Error(`Failed to create test admin: ${error.message}`);

  console.log(JSON.stringify({ id: adminUser.id, email, password, runId: RUN_ID }));
  console.error('✅ Fixture ready.');
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
