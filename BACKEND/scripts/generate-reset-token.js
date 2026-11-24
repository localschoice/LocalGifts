/**
 * scripts/generate-reset-token.js
 *
 * TASK 31 verification helper ONLY — generates a real Supabase recovery
 * link for a given email and resolves it down to the real access_token a
 * customer's browser would land on after clicking the emailed link
 * (following the same real redirect hop
 * `smoke-test-profile-settings.js` already proved works). Lets the
 * Playwright frontend verification navigate directly to
 * `/reset-password#access_token=...&type=recovery` without needing
 * backend (supabaseAdmin) access itself — same "frontend Playwright
 * scripts stay out of supabaseAdmin" boundary TASK 26/27's own
 * verification-only backend scripts already established.
 *
 * Usage: node scripts/generate-reset-token.js <email>
 * Prints: the raw access_token (last stdout line, no other output).
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/generate-reset-token.js <email>');
  process.exit(1);
}

async function main() {
  const { data: linkData, error } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email });
  if (error) throw error;

  const res = await fetch(linkData.properties.action_link, { redirect: 'manual' });
  const location = res.headers.get('location');
  const hash = location?.split('#')[1] ?? '';
  const accessToken = new URLSearchParams(hash).get('access_token');
  if (!accessToken) throw new Error(`Could not resolve access_token from redirect: ${location}`);

  console.log(accessToken);
}

main().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
