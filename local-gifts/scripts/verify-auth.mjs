/**
 * scripts/verify-auth.mjs — TASK 10 auth verification.
 *
 * Exercises the EXACT mechanism src/lib/auth/AuthProvider.jsx and
 * src/services/api.ts use — the real @supabase/supabase-js package this
 * app depends on, real env vars from .env, real signInWithPassword,
 * real Bearer-token round trip to the real running backend — from Node,
 * since no browser-automation tool is available in this environment to
 * click through the actual React UI. This verifies the CORE auth
 * mechanism the whole app depends on; it does not click through
 * AuthGuard's redirect or the sign-in page's own error rendering (those
 * were verified by code review + the route-availability checks already
 * run, and are simple enough — a useEffect + router.replace — that this
 * is a reasonable, disclosed limit, same posture as the backend's own
 * honest-disclosure precedent for things this environment can't fully
 * automate (e.g. TASK 1C's Mollie checkout UI).
 *
 * Usage: node scripts/verify-auth.mjs <email> <password>
 */
import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

// No `dotenv` package in this project (Next.js loads .env itself) — parse
// it manually for this standalone script rather than adding a dependency
// just for a one-off verification script.
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) process.env[match[1]] ??= match[2];
}

const [, , email, password] = process.argv;
if (!email || !password) {
  console.error('Usage: node scripts/verify-auth.mjs <email> <password>');
  process.exit(1);
}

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
  console.log('\n🧪  TASK 10 — Frontend Auth Verification\n');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  check('NEXT_PUBLIC_SUPABASE_URL is a real value, not a placeholder', !!supabaseUrl && !supabaseUrl.includes('your-'), supabaseUrl);
  check('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is a real value, not a placeholder', !!supabaseKey && !supabaseKey.includes('your-'), supabaseKey?.slice(0, 20) + '…');

  // Same client construction as src/lib/supabase/client.js (persistSession
  // doesn't matter here — Node has no localStorage — but the auth call
  // itself is identical).
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  check('supabase.auth.signInWithPassword succeeds against the real Supabase project', !error && !!data.session, error?.message);
  if (!data.session) {
    console.log('\nCannot continue — sign-in failed.\n');
    process.exit(1);
  }

  const accessToken = data.session.access_token;
  check('A real access_token is returned', typeof accessToken === 'string' && accessToken.length > 20);

  // Same request shape as src/services/api.ts's interceptor.
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
  const res = await axios.get(`${apiBaseUrl}/api/business/capabilities`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    validateStatus: () => true,
  });
  check('GET /api/business/capabilities with the Bearer token succeeds (200) — the backend accepts this token AND recognizes this user as a business account', res.status === 200, `status=${res.status} body=${JSON.stringify(res.data)}`);

  // Confirm a bad/garbage token is correctly rejected — proves the backend
  // isn't just accepting anything.
  const badRes = await axios.get(`${apiBaseUrl}/api/business/capabilities`, {
    headers: { Authorization: 'Bearer not-a-real-token' },
    validateStatus: () => true,
  });
  check('A garbage Bearer token is correctly rejected (401)', badRes.status === 401, `status=${badRes.status}`);

  // Sign out — same SDK call src/lib/auth/AuthProvider.jsx's signOut()
  // makes.
  const { error: signOutErr } = await supabase.auth.signOut();
  check('supabase.auth.signOut() succeeds', !signOutErr, signOutErr?.message);

  const { data: afterSignOut } = await supabase.auth.getSession();
  check('Session is genuinely gone after sign-out', afterSignOut.session === null);

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
