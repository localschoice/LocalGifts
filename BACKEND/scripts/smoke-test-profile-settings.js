/**
 * scripts/smoke-test-profile-settings.js
 *
 * TASK 31 — live regression test for the new backend surface:
 *   - PATCH /api/lg/me/profile (name + locale)
 *   - GET/PATCH /api/lg/me/settings (notification toggles)
 *   - GET /api/customer/me (reused, unchanged — read confirmation only)
 *   - POST /api/auth/forgot-password (generic response, real vs. made-up email)
 *   - POST /api/auth/reset-password (a real recovery link end to end, and
 *     the distinct expired/invalid-token error)
 *
 * Uses [SMOKE TEST] labeling and delivered+...@resend.dev test addresses.
 * Not cleaned up (established convention for LG smoke tests).
 *
 * Usage: node scripts/smoke-test-profile-settings.js
 * Requires: the local dev server running on PORT (default 3001), and
 * migration 134_lg_customer_settings.sql already applied.
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-profile-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] Original Name ${tag}`, email, locale: 'en' });
  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInErr) throw new Error(`createConfirmedCustomer(${tag}) sign-in: ${signInErr.message}`);
  return { id: authUser.user.id, email, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function main() {
  console.log(`\n🧪 TASK 31 — Profile / Settings / Forgot-Reset password — RUN_ID=${RUN_ID}\n`);

  const customer = await createConfirmedCustomer('owner');

  const get = async (path, auth) => {
    const res = await fetch(`${APP_URL}${path}`, { headers: auth.authHeader });
    return { status: res.status, data: await res.json() };
  };
  const patch = async (path, auth, body) => {
    const res = await fetch(`${APP_URL}${path}`, {
      method: 'PATCH', headers: { ...auth.authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return { status: res.status, data: await res.json() };
  };

  // ── GET /api/customer/me (reused, unchanged) ─────────────────────────
  {
    const res = await get('/api/customer/me', customer);
    check('GET /api/customer/me → 200', res.status === 200);
    check('GET /api/customer/me → real name/email/locale', res.data.name?.includes('Original Name') && res.data.email === customer.email && res.data.locale === 'en');
  }

  // ── PATCH /api/lg/me/profile — name ──────────────────────────────────
  {
    const res = await patch('/api/lg/me/profile', customer, { name: 'Updated Test Name' });
    check('PATCH profile (name) → 200', res.status === 200, JSON.stringify(res.data));
    check('PATCH profile (name) → returns the new name', res.data.name === 'Updated Test Name');

    const reread = await get('/api/customer/me', customer);
    check('Name change persisted — GET /api/customer/me reflects it', reread.data.name === 'Updated Test Name');
  }

  // ── PATCH /api/lg/me/profile — locale ────────────────────────────────
  {
    const res = await patch('/api/lg/me/profile', customer, { locale: 'nl' });
    check('PATCH profile (locale) → 200', res.status === 200);
    check('PATCH profile (locale) → returns nl', res.data.locale === 'nl');

    const badLocale = await patch('/api/lg/me/profile', customer, { locale: 'fr' });
    check('PATCH profile with an unsupported locale → 400', badLocale.status === 400);
  }

  {
    const empty = await patch('/api/lg/me/profile', customer, {});
    check('PATCH profile with no fields → 400', empty.status === 400);
    const blankName = await patch('/api/lg/me/profile', customer, { name: '   ' });
    check('PATCH profile with a blank name → 400', blankName.status === 400);
  }

  // ── GET /api/lg/me/settings — defaults before any row exists ─────────
  {
    const res = await get('/api/lg/me/settings', customer);
    check('GET settings (no row yet) → 200 with real defaults', res.status === 200 && res.data.notify_transactional === true && res.data.notify_marketing === false, JSON.stringify(res.data));
  }

  // ── PATCH /api/lg/me/settings — partial update leaves the other field alone ──
  {
    const res = await patch('/api/lg/me/settings', customer, { notify_marketing: true });
    check('PATCH settings (marketing only) → 200', res.status === 200, JSON.stringify(res.data));
    check('PATCH settings → notify_marketing updated to true', res.data.notify_marketing === true);
    check('PATCH settings → notify_transactional untouched (still true)', res.data.notify_transactional === true);

    const res2 = await patch('/api/lg/me/settings', customer, { notify_transactional: false });
    check('PATCH settings (transactional only) → notify_transactional now false', res2.data.notify_transactional === false);
    check('PATCH settings (transactional only) → notify_marketing still true (from the earlier write)', res2.data.notify_marketing === true);

    const reread = await get('/api/lg/me/settings', customer);
    check('Settings changes persisted across a fresh GET', reread.data.notify_transactional === false && reread.data.notify_marketing === true, JSON.stringify(reread.data));
  }

  // ── Cross-account isolation ───────────────────────────────────────────
  {
    const other = await createConfirmedCustomer('other');
    const res = await get('/api/lg/me/settings', other);
    check('A different account gets its OWN default settings, not the first customer\'s', res.data.notify_transactional === true && res.data.notify_marketing === false, JSON.stringify(res.data));
  }

  // ── Forgot password — same generic response for a real vs. made-up email ──
  {
    const realRes = await fetch(`${APP_URL}/api/auth/forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: customer.email }),
    });
    const realBody = await realRes.json();
    const fakeRes = await fetch(`${APP_URL}/api/auth/forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `delivered+nonexistent-${RUN_ID}@resend.dev` }),
    });
    const fakeBody = await fakeRes.json();
    check('Forgot-password: real email → 200', realRes.status === 200);
    check('Forgot-password: made-up email → also 200 (no enumeration)', fakeRes.status === 200);
    check('Forgot-password: identical response shape for both', JSON.stringify(realBody) === JSON.stringify(fakeBody), `${JSON.stringify(realBody)} vs ${JSON.stringify(fakeBody)}`);
  }

  // ── Reset password — a real recovery link end to end ──────────────────
  {
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery', email: customer.email,
    });
    if (linkErr) throw linkErr;
    const url = new URL(linkData.properties.action_link);
    // Real Supabase recovery links resolve via a verify redirect; the
    // access_token this app's own reset-password page consumes comes from
    // following that redirect (the browser lands on
    // {FRONTEND_URL}/reset-password#access_token=...). Simulate that hop
    // the same way the real email flow does: hit action_link, follow the
    // redirect, and parse the resulting hash — same shape the frontend
    // parses, not a shortcut around it.
    const followRes = await fetch(linkData.properties.action_link, { redirect: 'manual' });
    const location = followRes.headers.get('location');
    const hash = location?.split('#')[1] ?? '';
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    check('Real recovery link resolves to a redirect carrying access_token in the hash', !!accessToken, `location=${location}`);

    if (accessToken) {
      const newPassword = `NewPassword!${RUN_ID}`;
      const resetRes = await fetch(`${APP_URL}/api/auth/reset-password`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: accessToken, password: newPassword }),
      });
      check('Reset-password with the real token → 200', resetRes.status === 200, JSON.stringify(await resetRes.json().catch(() => null)));

      const signInRes = await supabaseAnon.auth.signInWithPassword({ email: customer.email, password: newPassword });
      check('The NEW password works for a real sign-in', !signInRes.error && !!signInRes.data.session, signInRes.error?.message);
    }
  }

  // ── Reset password — invalid/made-up token gets the distinct error ────
  {
    const res = await fetch(`${APP_URL}/api/auth/reset-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: 'not-a-real-token-at-all', password: 'SomePassword123' }),
    });
    const body = await res.json();
    check('Reset-password with an invalid token → 400', res.status === 400);
    check('Reset-password with an invalid token → the distinct "invalid or expired" message', /invalid or has expired/i.test(body.message ?? ''), JSON.stringify(body));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
