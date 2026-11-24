/**
 * scripts/verify-customer-auth.mjs — TASK 22, Part 1 customer auth verification.
 *
 * Mirrors scripts/verify-auth.mjs's own pattern (TASK 10) exactly, adapted
 * for the customer auth architecture (src/lib/auth/CustomerAuthProvider.jsx):
 * real backend register, real Supabase sign-in, a real Bearer token
 * accepted by a real requireCustomerAuth-gated endpoint, a garbage token
 * rejected, sign-out genuinely clearing the session. Self-contained (no
 * pre-existing test account needed) — creates and confirms its own
 * [SMOKE TEST] customer, using SUPABASE_SERVICE_ROLE_KEY ONLY here, in a
 * standalone Node script — never wired into any client-side app code (see
 * GUIDE.md's own note on this key's scope), same posture
 * scripts/verify-gifts.mjs already established for this project.
 *
 * Usage: node scripts/verify-customer-auth.mjs
 * Requires: the local dev backend running on NEXT_PUBLIC_API_URL (default localhost:3001).
 */
import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) process.env[match[1]] ??= match[2];
}

const RUN_ID = Date.now();
const TEST_EMAIL = `delivered+lg-customer-auth-verify-${RUN_ID}@resend.dev`;
const TEST_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

async function main() {
  console.log('\n🧪  TASK 22, Part 1 — Customer Auth Verification\n');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  check('NEXT_PUBLIC_SUPABASE_URL is a real value', !!supabaseUrl && !supabaseUrl.includes('your-'), supabaseUrl);
  check('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is a real value', !!supabaseKey && !supabaseKey.includes('your-'));
  check('SUPABASE_SERVICE_ROLE_KEY is present (test-setup only, never shipped to client code)', !!serviceRoleKey);

  // Same client construction as src/lib/supabase/client.js — the real
  // customer auth path this whole test proves. ⚠️ TASK 24 (Unified Login)
  // deleted the separate customerClient.js this comment used to point at
  // and collapsed both apps onto this one shared client; unaffected here
  // since this script always constructed its own client rather than
  // importing the app's file.
  const customerSupabase = createClient(supabaseUrl, supabaseKey);
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  // ── 1. Register via the REAL backend endpoint (not a direct Supabase signUp) ──
  const registerRes = await axios.post(`${apiBaseUrl}/api/auth/register`, {
    name: '[SMOKE TEST] Customer Auth Verify',
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    locale: 'en',
  }, { validateStatus: () => true });
  check('POST /api/auth/register succeeds (201) — real backend endpoint, not a direct Supabase signUp',
    registerRes.status === 201 && !!registerRes.data?.id, `status=${registerRes.status} body=${JSON.stringify(registerRes.data)}`);
  const customerId = registerRes.data?.id;

  const { data: profile } = await admin.from('profiles').select('id, email, name').eq('id', customerId).maybeSingle();
  check('A real profiles row was created by the register call (not skipped, as a direct client-side signUp would)',
    profile?.email === TEST_EMAIL, JSON.stringify(profile));

  // Confirm the email — register() creates an unconfirmed account (real
  // verification-email flow); this test-only step mirrors the same bypass
  // every backend smoke test already uses for its own test accounts.
  await admin.auth.admin.updateUserById(customerId, { email_confirm: true });

  // ── 2. Sign in — the REAL primary session source (client-side Supabase) ──
  const { data: signInData, error: signInErr } = await customerSupabase.auth.signInWithPassword({ email: TEST_EMAIL, password: TEST_PASSWORD });
  check('customerSupabase.auth.signInWithPassword succeeds — same call CustomerAuthProvider.signIn() makes',
    !signInErr && !!signInData.session, signInErr?.message);
  if (!signInData.session) { console.log('\nCannot continue — sign-in failed.\n'); process.exit(1); }

  const accessToken = signInData.session.access_token;
  const refreshToken = signInData.session.refresh_token;
  check('A real access_token is returned', typeof accessToken === 'string' && accessToken.length > 20);
  check('A real refresh_token is returned (the whole reason sign-in goes through the client SDK directly, not just the backend JSON response — see CustomerAuthProvider.jsx)',
    typeof refreshToken === 'string' && refreshToken.length > 10);

  // ── 3. The backend's own login endpoint — the AUTH-01 side-effect call ──
  const loginRes = await axios.post(`${apiBaseUrl}/api/auth/login`, { email: TEST_EMAIL, password: TEST_PASSWORD }, { validateStatus: () => true });
  check('POST /api/auth/login (the CustomerAuthProvider.signIn() fire-and-forget side-effect call) also succeeds independently (200)',
    loginRes.status === 200 && !!loginRes.data?.access_token, `status=${loginRes.status}`);

  // ── 4. Bearer token accepted by a real requireCustomerAuth-gated endpoint ──
  const meGiftsRes = await axios.get(`${apiBaseUrl}/api/lg/me/gifts`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    validateStatus: () => true,
  });
  check('GET /api/lg/me/gifts with the real Bearer token succeeds (200) — requireCustomerAuth accepts it',
    meGiftsRes.status === 200, `status=${meGiftsRes.status} body=${JSON.stringify(meGiftsRes.data)}`);

  // ── 5. Garbage token correctly rejected ──
  const badRes = await axios.get(`${apiBaseUrl}/api/lg/me/gifts`, {
    headers: { Authorization: 'Bearer not-a-real-token' },
    validateStatus: () => true,
  });
  check('A garbage Bearer token is correctly rejected (401)', badRes.status === 401, `status=${badRes.status}`);

  // ── 6. Forgot-password endpoint reachable (no email-enumeration leak) ──
  const forgotRes = await axios.post(`${apiBaseUrl}/api/auth/forgot-password`, { email: TEST_EMAIL }, { validateStatus: () => true });
  const forgotResUnknown = await axios.post(`${apiBaseUrl}/api/auth/forgot-password`, { email: 'definitely-not-registered-xyz@resend.dev' }, { validateStatus: () => true });
  check('POST /api/auth/forgot-password succeeds for a real email (200)', forgotRes.status === 200, `status=${forgotRes.status}`);
  check('POST /api/auth/forgot-password returns the SAME response shape for an unknown email (no enumeration leak)',
    forgotResUnknown.status === forgotRes.status && forgotResUnknown.data?.message === forgotRes.data?.message,
    JSON.stringify({ known: forgotRes.data, unknown: forgotResUnknown.data }));

  // ── 7. Sign out genuinely clears the session ──
  const { error: signOutErr } = await customerSupabase.auth.signOut();
  check('customerSupabase.auth.signOut() succeeds', !signOutErr, signOutErr?.message);
  const { data: afterSignOut } = await customerSupabase.auth.getSession();
  check('Session is genuinely gone after sign-out', afterSignOut.session === null);

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  console.log(`  Test customer (not cleaned up, per this project's established convention): ${customerId} (${TEST_EMAIL})\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
