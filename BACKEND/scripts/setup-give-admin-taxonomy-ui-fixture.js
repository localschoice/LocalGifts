/**
 * scripts/setup-give-admin-taxonomy-ui-fixture.js
 *
 * Give Admin (track 02) — TASK 1's frontend Playwright pass needs a real
 * admin_users row to log into the real admin UI with. This script only
 * exists because `admin/` has no `bcrypt`/`playwright` reachable from its
 * own node_modules (sibling packages in this monorepo, not ancestors —
 * Node's module resolution doesn't walk sideways) — same fixture-handoff
 * split this repo already uses elsewhere (e.g.
 * setup-mygifts-playwright-fixtures.js → local-gifts/scripts/verify-
 * mygifts-flow.mjs): a BACKEND-side script (has bcrypt) creates the real
 * row and prints credentials as JSON; the UI script (has playwright, in
 * local-gifts/node_modules) reads them and never needs bcrypt itself.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-give-admin-taxonomy-ui-fixture.js 2>/dev/null | tail -1 > /tmp/give-admin-ui-fixture.json
 *   cd local-gifts && node scripts/verify-give-admin-taxonomy-ui.mjs /tmp/give-admin-ui-fixture.json
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const email = `give-admin-taxonomy-ui-smoketest-${RUN_ID}@example.com`;
const password = `SmokeTest!${RUN_ID}`;

async function main() {
  console.error('Setting up TASK 1 Give Admin Taxonomy UI fixture…');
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
