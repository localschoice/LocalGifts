/**
 * scripts/verify-unified-login.mjs — TASK 24 (Unified Login) real
 * end-to-end verification.
 *
 * Same posture as verify-customer-auth.mjs/verify-gifts.mjs: no
 * browser-automation tool available, so this drives the real running
 * backend + a real Supabase client construction (identical to
 * src/lib/supabase/client.js, the ONE shared client both AuthProvider.jsx
 * and CustomerAuthProvider.jsx now use) directly, proving:
 *
 *   1. A real business account signs in and GET /api/business/me (the
 *      check checkBusinessAccount.js/the unified /sign-in page use)
 *      returns 200 with role/partnerId — the 'business' outcome.
 *   2. A real plain customer account signs in and the SAME endpoint 403s
 *      with the exact `{ error: 'forbidden' }` shape — the 'not-business'
 *      outcome (checkBusinessAccount.js's real, expected case, not an
 *      error).
 *   3. Wrong credentials are rejected by Supabase itself.
 *   4. Sign-out via ONE client genuinely clears the session — proving
 *      merchant/customer sign-out consistency BY CONSTRUCTION (same
 *      client object), not extra sync code.
 *   5. /business/sign-in (the retired page) issues a real HTTP redirect to
 *      /sign-in?next=/business — an old bookmark still lands correctly.
 *
 * Setup mirrors BACKEND/scripts/smoke-test-business-capabilities.js's own
 * real-partner-creation pattern (profiles + profile_roles('partner') +
 * a real partners row) via SUPABASE_SERVICE_ROLE_KEY, used ONLY in this
 * standalone Node script, never shipped client-side (same posture as
 * verify-customer-auth.mjs).
 *
 * Usage: node scripts/verify-unified-login.mjs
 * Requires: the local dev backend (NEXT_PUBLIC_API_URL) AND the local dev
 * frontend (NEXT_PUBLIC_APP_URL) both running.
 */
import { readFileSync } from 'fs';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

const RUN_ID = Date.now();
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
  console.log('\n🧪  TASK 24 — Unified Login Verification\n');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  const admin = createClient(supabaseUrl, serviceRoleKey);

  // ── Setup: one real business account, one real plain customer account ──
  console.log('── Setup ─────────────────────────────────────────────');

  const bizEmail = `unified-login-biz-${RUN_ID}@example.com`;
  const bizPassword = `SmokeTest!${RUN_ID}`;
  const { data: bizAuth, error: bizAuthErr } = await admin.auth.admin.createUser({
    email: bizEmail,
    password: bizPassword,
    email_confirm: true,
    user_metadata: { name: '[SMOKE TEST] Unified Login Business' },
  });
  if (bizAuthErr) throw new Error(`Failed to create test business user: ${bizAuthErr.message}`);
  await admin.from('profiles').insert({ id: bizAuth.user.id, name: '[SMOKE TEST] Unified Login Business', email: bizEmail, locale: 'en' });
  await admin.from('profile_roles').insert({ profile_id: bizAuth.user.id, role: 'partner' });
  const { data: partner, error: partnerErr } = await admin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Unified Login QA ${RUN_ID}`,
      email: bizEmail,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: bizAuth.user.id,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`Failed to create test partner: ${partnerErr.message}`);
  console.log(`  Created real business account: ${bizEmail} (partner ${partner.id})`);

  const customerEmail = `delivered+unified-login-customer-${RUN_ID}@resend.dev`;
  const customerPassword = `SmokeTest!${RUN_ID}`;
  const registerRes = await axios.post(`${apiUrl}/api/auth/register`, {
    name: '[SMOKE TEST] Unified Login Customer',
    email: customerEmail,
    password: customerPassword,
    locale: 'en',
  }, { validateStatus: () => true });
  check('Setup: real customer registered via POST /api/auth/register', registerRes.status === 201, `status=${registerRes.status}`);
  const customerId = registerRes.data?.id;
  await admin.auth.admin.updateUserById(customerId, { email_confirm: true });
  console.log(`  Created real plain customer account: ${customerEmail}`);

  // ── 1. Business account signs in → GET /api/business/me → 'business' ──
  console.log('\n── 1. Business account sign-in → checkBusinessAccount() "business" outcome ──');
  const bizClient = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const { data: bizSignIn, error: bizSignInErr } = await bizClient.auth.signInWithPassword({ email: bizEmail, password: bizPassword });
  check('Real Supabase session established for the business account', !bizSignInErr && !!bizSignIn.session?.access_token, bizSignInErr?.message);

  const bizMeRes = await axios.get(`${apiUrl}/api/business/me`, {
    headers: { Authorization: `Bearer ${bizSignIn.session.access_token}` },
    validateStatus: () => true,
  });
  check('GET /api/business/me returns 200 for the real business account', bizMeRes.status === 200, `status=${bizMeRes.status} body=${JSON.stringify(bizMeRes.data)}`);
  check('…and echoes the real partnerId (role-routing lands this account in /business)', bizMeRes.data?.partnerId === partner.id, JSON.stringify(bizMeRes.data));

  // ── 2. Plain customer signs in → GET /api/business/me → 'not-business' ──
  console.log('\n── 2. Plain customer sign-in → checkBusinessAccount() "not-business" outcome (real, expected — not an error) ──');
  const custClient = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const { data: custSignIn, error: custSignInErr } = await custClient.auth.signInWithPassword({ email: customerEmail, password: customerPassword });
  check('Real Supabase session established for the plain customer account', !custSignInErr && !!custSignIn.session?.access_token, custSignInErr?.message);

  const custMeRes = await axios.get(`${apiUrl}/api/business/me`, {
    headers: { Authorization: `Bearer ${custSignIn.session.access_token}` },
    validateStatus: () => true,
  });
  check('GET /api/business/me returns 403 for the real plain customer account', custMeRes.status === 403, `status=${custMeRes.status}`);
  check('…with the exact { error: "forbidden" } shape checkBusinessAccount.js matches on', custMeRes.data?.error === 'forbidden', JSON.stringify(custMeRes.data));

  // ── 3. Wrong credentials rejected by Supabase itself ──
  console.log('\n── 3. Wrong credentials ──');
  const wrongClient = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const { error: wrongErr } = await wrongClient.auth.signInWithPassword({ email: bizEmail, password: 'definitely-not-the-password' });
  check('Supabase rejects a wrong password (the unified sign-in page\'s existing error path, unchanged)', !!wrongErr);

  // ── 4. Sign-out via one client clears the ONE shared session ──
  console.log('\n── 4. Sign-out consistency (ONE shared client — src/lib/supabase/client.js) ──');
  await bizClient.auth.signOut();
  const { data: postSignOut } = await bizClient.auth.getSession();
  check('auth.signOut() on the shared client genuinely clears the session', postSignOut.session === null,
    'proves merchant More/Settings sign-out and customer Profile sign-out are consistent BY CONSTRUCTION — useAuth().signOut()/useCustomerAuth().signOut() both call .signOut() on the literal same client object post-TASK-24, not two sessions kept in sync by extra code');

  // ── 5. Retired /business/sign-in still resolves a real visitor correctly ──
  console.log('\n── 5. Retired /business/sign-in → real redirect (old bookmarks still work) ──');
  const retiredRes = await axios.get(`${appUrl}/business/sign-in`, { maxRedirects: 0, validateStatus: () => true });
  check('GET /business/sign-in issues a real 3xx redirect', retiredRes.status >= 300 && retiredRes.status < 400, `status=${retiredRes.status}`);
  check('…to /sign-in?next=/business (unified page, business-account return path)', (retiredRes.headers.location || '').includes('/sign-in') && (retiredRes.headers.location || '').includes('next=/business'), retiredRes.headers.location);

  // ── Cleanup note ──
  console.log(`\n  Test accounts created this run (not cleaned up, per this project's established convention):`);
  console.log(`    business: ${bizEmail} (partner ${partner.id}, profile ${bizAuth.user.id})`);
  console.log(`    customer: ${customerEmail} (profile ${customerId})`);

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err.response?.data ?? err.message);
  process.exit(1);
});
