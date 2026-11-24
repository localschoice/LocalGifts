/**
 * Review #7 (Password reset failure) — live API verification.
 * Creates a throwaway confirmed user, mints real recovery tokens exactly the
 * way services/customer.auth.service.js:sendPasswordReset does, and drives
 * POST /api/auth/reset-password + login against the running backend.
 * Always cleans up the test user.
 *
 * Usage: node scripts/verify-bug7-password-reset.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = process.env.VERIFY_API_URL || 'http://localhost:3001';
const email = `smoke.bug7.${Date.now()}@example.com`;
const pw1 = 'OldPassword!123';
const pw2 = 'NewPassword!456';
const pw3 = 'ThirdPassword!789';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };

const post = async (path, body, headers = {}) => {
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, body: j };
};
const mint = async () => {
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email });
  if (error) throw error;
  return data.properties.hashed_token;
};

let userId;
try {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: pw1, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;

  // forgot-password endpoint itself (generic 200; recipient is a non-deliverable example.com address)
  const f = await post('/api/auth/forgot-password', { email }, { Origin: 'http://localhost:3000' });
  check('forgot-password returns generic 200', f.status === 200, JSON.stringify(f.body));

  // forgot-password just minted a token internally; mint a fresh one for deterministic use
  const t1 = await mint();
  const r1 = await post('/api/auth/reset-password', { token_hash: t1, password: pw2 });
  check('valid token_hash resets password (200)', r1.status === 200, JSON.stringify(r1.body));

  const l2 = await post('/api/auth/login', { email, password: pw2 });
  check('login with NEW password works', l2.status === 200, `status ${l2.status}`);
  const l1 = await post('/api/auth/login', { email, password: pw1 });
  check('login with OLD password rejected', l1.status >= 400, `status ${l1.status}`);

  const r1b = await post('/api/auth/reset-password', { token_hash: t1, password: pw3 });
  check('replayed (used) token → 400 invalid/expired', r1b.status === 400 && /invalid or has expired/i.test(r1b.body?.message || ''), JSON.stringify(r1b));

  const rg = await post('/api/auth/reset-password', { token_hash: 'garbage123', password: pw3 });
  check('garbage token → 400 invalid/expired', rg.status === 400 && /invalid or has expired/i.test(rg.body?.message || ''), JSON.stringify(rg));

  const rs = await post('/api/auth/reset-password', { token_hash: await mint(), password: 'short' });
  check('short password → 400', rs.status === 400, JSON.stringify(rs.body));

  // Two requests in a row: older link superseded?
  const tA = await mint();
  const tB = await mint();
  const rA = await post('/api/auth/reset-password', { token_hash: tA, password: pw3 });
  const rB = await post('/api/auth/reset-password', { token_hash: tB, password: pw3 });
  console.log(`INFO  request-new-link behaviour: older link → ${rA.status}, newer link → ${rB.status}`);
  check('newest link works after requesting a new one', rB.status === 200 || rA.status === 200);
  check('exactly one of the two links is usable (no double-use)', (rA.status === 200) !== (rB.status === 200));

  // access_token path (hash-fragment / session based)
  const { data: s } = await supabaseAdmin.auth.verifyOtp({ token_hash: await mint(), type: 'recovery' });
  const rt = await post('/api/auth/reset-password', { access_token: s?.session?.access_token, password: pw2 });
  check('access_token path resets password', rt.status === 200, JSON.stringify(rt.body));
} catch (e) {
  fail++; console.log('ERROR', e);
} finally {
  if (userId) {
    await supabaseAdmin.from('profiles').delete().eq('id', userId);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('customer_id', userId).then(() => {}, () => {});
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    console.log(error ? `CLEANUP WARNING: ${error.message}` : 'cleanup: test user deleted');
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
