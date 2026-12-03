/**
 * scripts/verify-profile-flow.mjs — TASK 31 real end-to-end Playwright
 * verification (Profile home + sign-out, Account Details name/password
 * update, Settings toggle persistence, Forgot/Reset password through the
 * real UI including a real recovery link, invalid-token error).
 *
 * Fixtures:
 *   cd BACKEND && node scripts/setup-profile-playwright-fixtures.js 2>/dev/null | grep -m1 '^{' > /tmp/profile-fixtures.json
 *   cd local-gifts && node scripts/verify-profile-flow.mjs /tmp/profile-fixtures.json ../BACKEND
 *
 * The second argument is the BACKEND directory — this script shells out to
 * `scripts/generate-reset-token.js` there for a real recovery access_token
 * (frontend Playwright scripts stay out of supabaseAdmin, same boundary
 * TASK 27/28's own verification-only backend scripts established).
 */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';

if (!process.argv[2] || !process.argv[3]) {
  console.error("Usage: node scripts/verify-profile-flow.mjs '<fixtures JSON>' ../BACKEND");
  process.exit(1);
}

const arg = process.argv[2];
const FIXTURES = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const BACKEND_DIR = process.argv[3];
const BASE = 'http://localhost:3000';

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function signIn(page, email, password) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
}

function generateResetToken(email) {
  const out = execFileSync('node', ['scripts/generate-reset-token.js', email], { cwd: BACKEND_DIR, encoding: 'utf8' });
  return out.trim().split('\n').filter(Boolean).pop();
}

async function main() {
  const browser = await chromium.launch();
  console.log('\n🧪 TASK 31 — Profile / Account Details / Settings / Forgot-Reset Playwright verification\n');

  // ── Profile home ─────────────────────────────────────────────────────
  console.log('── Part B: Profile home ──');
  const context1 = await browser.newContext();
  const page1 = await context1.newPage();
  await signIn(page1, FIXTURES.email, FIXTURES.password);
  check('Sign-in succeeded', !page1.url().includes('/sign-in'));

  await page1.goto(`${BASE}/profile`);
  await page1.waitForSelector('text=Emma de Vries', { timeout: 15000 });
  let body = await page1.evaluate(() => document.body.innerText);
  check('Profile home shows the real account name', body.includes('Emma de Vries'));
  check('Profile home shows the real account email', body.includes(FIXTURES.email));
  check('Profile home has NO "Payment & receipts" row (real, confirmed gap — see KNOWN_ISSUES)', !/payment.*receipts/i.test(body));

  // ── Account Details: name update persists ───────────────────────────
  console.log('\n── Part C: Account Details ──');
  await page1.getByRole('link', { name: /account details/i }).click();
  await page1.waitForURL(/\/profile\/details$/, { timeout: 15000 });
  await page1.waitForSelector('text=Personal information', { timeout: 15000 });
  body = await page1.evaluate(() => document.body.innerText);
  check('Email shown as read-only with "Verified"', /verified/i.test(body));

  const nameInput = page1.locator('#name');
  await nameInput.fill('');
  await nameInput.fill('Updated Playwright Name');
  await page1.getByRole('button', { name: /save changes/i }).click();
  await page1.waitForSelector('text=Changes saved', { timeout: 15000 });
  check('Save changes succeeds', true);

  await page1.reload();
  await page1.waitForSelector('#name', { timeout: 15000 });
  const persistedName = await page1.locator('#name').inputValue();
  check('Name update persists across a reload', persistedName === 'Updated Playwright Name', persistedName);

  // Change password (no old password needed)
  await page1.getByRole('button', { name: /^change$/i }).click();
  await page1.waitForSelector('#newPassword', { timeout: 15000 });
  const newPassword = `ChangedPassword!${Date.now()}`;
  await page1.locator('#newPassword').fill(newPassword);
  await page1.locator('#confirmNewPassword').fill(newPassword);
  await page1.getByRole('button', { name: /update password/i }).click();
  // "text=Change" would match instantly regardless of state — the static
  // "...important account details change." copy below is always present.
  // Wait for the form field to actually disappear instead.
  await page1.waitForSelector('#newPassword', { state: 'detached', timeout: 15000 });
  check('Change-password form closes after a successful update', await page1.locator('#newPassword').count() === 0);

  // Sign out, then confirm the NEW password works — no old password was ever entered
  await page1.goto(`${BASE}/profile`);
  // 3 Dec 2026: sign-out is the "Log out" row of the profile's OTHER group and lands on Home
  await page1.waitForSelector('text=Log out', { timeout: 15000 });
  await page1.getByRole('button', { name: /log out/i }).click();
  await page1.waitForURL((url) => url.pathname === '/home', { timeout: 15000 });
  check('Sign out navigates to /home', page1.url().endsWith('/home'));

  const meCheck = await page1.evaluate(() => {
    const raw = Object.entries(localStorage).find(([k]) => k.startsWith('sb-') && k.endsWith('-auth-token'));
    return raw;
  });
  check('Sign out actually clears the session (no auth token left in localStorage)', !meCheck);

  await signIn(page1, FIXTURES.email, newPassword);
  check('The NEW password (no old password ever entered) works for a real sign-in', !page1.url().includes('/sign-in'));

  // ── Settings: toggles persist across a reload ────────────────────────
  console.log('\n── Part D: Settings ──');
  await page1.goto(`${BASE}/profile/settings`);
  await page1.waitForSelector('text=Transactional updates', { timeout: 15000 });
  const marketingSwitch = page1.getByRole('switch', { name: /gift inspiration/i });
  const before = await marketingSwitch.getAttribute('aria-checked');
  await marketingSwitch.click();
  await page1.waitForTimeout(800); // let the auto-save PATCH land
  const after = await marketingSwitch.getAttribute('aria-checked');
  check('Toggling a switch flips its state', before !== after, `${before} → ${after}`);

  await page1.reload();
  await page1.waitForSelector('text=Transactional updates', { timeout: 15000 });
  const afterReload = await page1.getByRole('switch', { name: /gift inspiration/i }).getAttribute('aria-checked');
  check('Toggle state persists across a reload (real backend, not just local state)', afterReload === after, `expected ${after}, got ${afterReload}`);

  // Language picker
  await page1.locator('button', { hasText: 'Language' }).click();
  await page1.waitForSelector('text=Nederlands', { timeout: 15000 });
  await page1.getByRole('button', { name: /nederlands/i }).click();
  await page1.waitForFunction(() => document.body.innerText.includes('Nederlands') && !document.body.innerText.includes('Selected'), { timeout: 15000 });
  body = await page1.evaluate(() => document.body.innerText);
  check('Selecting a language updates the shown current language', /Nederlands/.test(body));

  // ── Support: honest coming-soon states ───────────────────────────────
  console.log('\n── Part E: Help & Support ──');
  await page1.goto(`${BASE}/support`);
  await page1.waitForSelector('text=Browse by topic', { timeout: 15000 });
  await page1.getByRole('button', { name: /buying & sending/i }).click();
  body = await page1.evaluate(() => document.body.innerText);
  check('Tapping a topic shows an honest "coming soon" note, not fake content', /coming soon/i.test(body));
  check('Contact support is honestly disabled, not a fake mailto', await page1.getByRole('button', { name: /contact support/i }).isDisabled());

  // ── Forgot / Reset password, through the real UI ─────────────────────
  console.log('\n── Part A: Forgot / Reset password ──');
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await page2.goto(`${BASE}/forgot-password`);
  await page2.getByLabel(/email/i).fill(FIXTURES.email);
  await page2.getByRole('button', { name: /send reset link/i }).click();
  await page2.waitForSelector('text=Check your email', { timeout: 15000 });
  check('Forgot-password (real email) shows the generic confirmation', true);

  const context3 = await browser.newContext();
  const page3 = await context3.newPage();
  await page3.goto(`${BASE}/forgot-password`);
  await page3.getByLabel(/email/i).fill(`delivered+definitely-not-registered-${Date.now()}@resend.dev`);
  await page3.getByRole('button', { name: /send reset link/i }).click();
  await page3.waitForSelector('text=Check your email', { timeout: 15000 });
  check('Forgot-password (made-up email) shows the SAME generic confirmation', true);

  // A real recovery link, followed through the real reset-password page
  const accessToken = generateResetToken(FIXTURES.email);
  const context4 = await browser.newContext();
  const page4 = await context4.newPage();
  await page4.goto(`${BASE}/reset-password#access_token=${accessToken}&type=recovery`);
  await page4.waitForSelector('text=Create a new password', { timeout: 15000 });
  const finalPassword = `FinalPassword!${Date.now()}`;
  await page4.locator('#password').fill(finalPassword);
  await page4.locator('#confirmPassword').fill(finalPassword);
  await page4.getByRole('button', { name: /^reset password$/i }).click();
  await page4.waitForSelector('text=Password updated', { timeout: 15000 });
  check('Real reset link → real password reset → success confirmation', true);

  await signIn(page4, FIXTURES.email, finalPassword);
  check('The password set via the real reset link works for sign-in', !page4.url().includes('/sign-in'));

  // Invalid/expired token → distinct error, not generic
  const context5 = await browser.newContext();
  const page5 = await context5.newPage();
  await page5.goto(`${BASE}/reset-password#access_token=not-a-real-token&type=recovery`);
  await page5.waitForSelector('text=Create a new password', { timeout: 15000 });
  await page5.locator('#password').fill('SomePassword123');
  await page5.locator('#confirmPassword').fill('SomePassword123');
  await page5.getByRole('button', { name: /^reset password$/i }).click();
  await page5.waitForSelector('text=expired', { timeout: 15000 });
  body = await page5.evaluate(() => document.body.innerText);
  check('Invalid/expired token shows the distinct expired-link message, not a generic error', /expired/i.test(body) && !/could not reset your password/i.test(body));

  // No token at all in the URL
  const context6 = await browser.newContext();
  const page6 = await context6.newPage();
  await page6.goto(`${BASE}/reset-password`);
  await page6.waitForSelector("text=This reset link isn't valid", { timeout: 15000 });
  check('No token in the URL at all → the distinct "not valid" state, not a blank form', true);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
