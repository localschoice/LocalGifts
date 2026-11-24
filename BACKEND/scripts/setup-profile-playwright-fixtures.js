/**
 * scripts/setup-profile-playwright-fixtures.js
 *
 * TASK 31 — creates a real, live customer account for the Playwright-driven
 * frontend verification (`local-gifts/scripts/verify-profile-flow.mjs`).
 *
 * Usage: node scripts/setup-profile-playwright-fixtures.js 2>/dev/null | grep -m1 '^{' > /tmp/profile-fixtures.json
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;
const email = `delivered+lg-profile-pw-${RUN_ID}@resend.dev`;

async function main() {
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Profile PW' },
  });
  if (authErr) throw new Error(`createUser: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Emma de Vries', email, locale: 'en' });

  console.log(JSON.stringify({ id: authUser.user.id, email, password: PASSWORD }));
}

main().catch((err) => {
  console.error('❌ Setup failed:', err.message);
  process.exit(1);
});
