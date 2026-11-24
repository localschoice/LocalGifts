/**
 * scripts/setup-give-nav-playwright-fixtures.js — TASK 9 Playwright fixture:
 * one real, confirmed customer account, just to exercise BottomNav's
 * logged-in branch (`verify-give-nav.mjs`). No gifts/likes/locations needed
 * — this task's own verification checklist is nav-shape only (tab labels,
 * order, active-state matching, toggle routing), not any screen's content.
 *
 * Same throwaway-account pattern as setup-favorites-playwright-fixtures.js
 * (TASK 29): `delivered+tag@resend.dev`, `email_confirm: true` so no email
 * verification step is needed in the browser, `[SMOKE TEST]` name prefix
 * per this project's standing convention — delete via
 * `cleanup-smoke-test-data.js` after the verification run.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-give-nav-playwright-fixtures.js 2>/dev/null | tail -1 > /tmp/give-nav-fixtures.json
 *   cd local-gifts && node scripts/verify-give-nav.mjs /tmp/give-nav-fixtures.json
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function main() {
  console.error('Setting up TASK 9 Give-nav Playwright fixture…');

  const email = `delivered+lg-give-nav-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Give Nav' },
  });
  if (authErr) throw new Error(`createUser: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Give Nav', email, locale: 'en' });

  const fixtures = { owner: { id: authUser.user.id, email, password: PASSWORD } };
  console.log(JSON.stringify(fixtures));
  console.error('✅ Fixture ready.');
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
