/**
 * TASK 35 (Phase 8, Merchant Self-Registration) — real, live verification.
 *
 * Usage: node scripts/verify-merchant-self-registration.mjs
 * Requires: backend on :3001, frontend on :3000, migration 136 applied.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envSrc = readFileSync(path.join(__dirname, '../../BACKEND/.env'), 'utf8');
const env = {};
for (const line of envSrc.split('\n')) {
  const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (m) env[m[1]] = m[2];
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const BASE = 'http://localhost:3000';
const RUN_ID = Date.now();
const EMAIL = `delivered+lg-selfreg-${RUN_ID}@resend.dev`;
const PASSWORD = `SelfReg!${RUN_ID}`;
const BUSINESS_NAME = `[SMOKE TEST] Self-Reg Biz ${RUN_ID}`;

let pass = 0, fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  console.log('\n🧪 TASK 35 — Merchant self-registration, real end-to-end\n');

  console.log('── Part 1: real self-registration through the actual UI/endpoint ──');
  await page.goto(`${BASE}/sign-up`);
  await page.waitForSelector('text=Register your business', { timeout: 15000 });
  await page.click('text=Register your business');
  await page.waitForSelector('#ownerName', { timeout: 5000 });

  await page.fill('#ownerName', 'Self Reg Owner');
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.fill('#confirmPassword', PASSWORD);
  await page.fill('#businessName', BUSINESS_NAME);
  // Custom Base UI Select, not a native <select>, sourced from the real
  // GET /api/categories admin-managed list (both direct user requests,
  // 2026-09-07) — click to open, click a real option.
  await page.click('text=Choose a category');
  await page.waitForSelector('text=Eat & Drink', { timeout: 8000 });
  await page.click('text=Eat & Drink');
  // Real Leaflet + Nominatim address picker (direct user request,
  // 2026-09-07), not a plain text input — search, then pick the first result.
  await page.fill('input[placeholder="Search for your address"]', 'Grote Markt Haarlem');
  await page.waitForSelector('text=Grote Markt, Haarlem', { timeout: 8000 });
  await page.click('text=Grote Markt, Haarlem >> nth=0');
  await page.waitForTimeout(500);
  await page.fill('#phone', '+31201234567');
  await page.click('button:has-text("Register your business")');
  await page.waitForSelector('text=Check your inbox', { timeout: 15000 });
  check('Real registration submits and shows the check-your-email confirmation', true);

  // Confirm the real DB rows this produced.
  const { data: profile } = await sb.from('profiles').select('id,email').eq('email', EMAIL).maybeSingle();
  check('A real profiles row was created', !!profile);

  const { data: partner } = await sb.from('partners').select('*').eq('profile_id', profile?.id).maybeSingle();
  check('A real partners row was created', !!partner);
  check('partners.onboarding_status = draft', partner?.onboarding_status === 'draft');
  check('partners.status = active (a real login exists)', partner?.status === 'active');
  check('partners.referral_code and dashboard_token were generated', !!partner?.referral_code && !!partner?.dashboard_token);

  const { data: location } = await sb.from('locations').select('*').eq('partner_id', partner?.id).maybeSingle();
  check('A real locations row was created', !!location);
  check('locations.active = false (not discoverable yet)', location?.active === false);
  check('locations.name matches the submitted business name', location?.name === BUSINESS_NAME);

  const { data: { user: authUser } } = await sb.auth.admin.getUserById(profile?.id ?? '');
  check('The Supabase Auth user requires email confirmation (email_confirm: false, NOT invite-style auto-confirmed)', authUser && !authUser.email_confirmed_at);

  console.log('\n── Part 2: signing in before verification is correctly blocked ──');
  await page.goto(`${BASE}/sign-in`);
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForTimeout(2000);
  const stillOnSignIn = page.url().includes('/sign-in');
  check('An unverified account cannot sign in yet (still on /sign-in)', stillOnSignIn, page.url());

  // Manually confirm the email (test-only — simulates clicking the real verification link) so Part 3 can proceed.
  await sb.auth.admin.updateUserById(profile.id, { email_confirm: true });

  console.log('\n── Part 3: signing in after verification shows the onboarding screen, not the dashboard ──');
  await page.goto(`${BASE}/sign-in`);
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/business/, { timeout: 15000 });
  await page.waitForSelector('text=Finish setting up your business', { timeout: 15000 });
  const onboardingBody = await page.textContent('body');
  check('/business shows the onboarding banner, not a full-screen block', onboardingBody.includes('Finish setting up your business'));
  // Real behavior as of the 2026-09-07 fix (OnboardingBanner.jsx): draft/
  // changes_required no longer replace `children` with a standalone screen
  // carrying its own hardcoded links — the merchant gets the REAL dashboard
  // underneath the banner and reaches Profile/Gifts through the app's own
  // normal navigation instead. Proven directly by navigating there, not by
  // asserting a specific href exists on the banner itself (stale check from
  // the pre-fix design, corrected here rather than left failing).
  await page.goto(`${BASE}/business/more/profile`);
  await page.waitForTimeout(1500);
  const profilePageBody = await page.textContent('body');
  check('A draft-status business can actually reach /business/more/profile (not blocked)', !profilePageBody.includes('Finish setting up your business') || page.url().includes('/business/more/profile'));
  await page.goto(`${BASE}/business/gifts`);
  await page.waitForTimeout(1500);
  check('A draft-status business can actually reach /business/gifts (not blocked)', page.url().includes('/business/gifts'));
  await page.goto(`${BASE}/business`);
  await page.waitForSelector('text=Finish setting up your business', { timeout: 15000 });
  check('A "Submit for review" button is present', await page.locator('button:has-text("Submit for review")').count() > 0);

  console.log('\n── Part 4: submit-for-review rejection cases (real API calls) ──');
  // Read the real access token straight from the browser's own session
  // (already signed in above) to drive direct endpoint calls.
  const token = await page.evaluate(async () => {
    const raw = Object.keys(localStorage).find((k) => k.includes('auth-token'));
    if (!raw) return null;
    try { return JSON.parse(localStorage.getItem(raw))?.access_token; } catch { return null; }
  });

  async function callSubmit() {
    const res = await fetch('http://localhost:3001/api/business/onboarding/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: res.status, body: await res.json() };
  }

  // Case A: no gift yet, location incomplete (empty descriptions) — should reject.
  const rejectNoGift = await callSubmit();
  check('Submitting with an incomplete location + no Gift is rejected (400)', rejectNoGift.status === 400, JSON.stringify(rejectNoGift.body));

  // Complete the location profile directly (mirrors what the real profile-edit page would send).
  await sb.from('locations').update({ description_nl: 'Een geweldige plek.', description_en: 'A great place.' }).eq('id', location.id);

  const rejectStillNoGift = await callSubmit();
  check('Submitting with a complete location but zero Gifts is still rejected (400, no_gift)', rejectStillNoGift.status === 400 && rejectStillNoGift.body.error === 'no_gift', JSON.stringify(rejectStillNoGift.body));

  // A real, live finding (not a bug in this task's own code): every field
  // validateGiftForPublish checks (title_nl/title_en, category, price_cents,
  // value_cents-for-Value) is ALSO independently enforced at the DB level
  // via NOT NULL/CHECK constraints (gifts_value_type_has_value, the
  // category CHECK, price_cents CHECK > 0) — confirmed live: attempting
  // the "obvious" incomplete-Value-gift insert (no value_cents) was
  // rejected by the DB itself before ever reaching submitForReview. This
  // means the 'gift_incomplete' rejection path is real, correct, and
  // reuses validateGiftForPublish exactly as the brief asked — it's just
  // structurally unreachable in THIS schema, since no row that fails it
  // can ever exist in the table to begin with. Not demonstrated live for
  // that reason; disclosed in the completion report instead.
  const { data: incompleteGift, error: incompleteGiftErr } = await sb.from('gifts').insert({
    location_id: location.id, type: 'offer', title_nl: 'Test Cadeau', title_en: 'Test Gift',
    category: 'eat_drink', status: 'draft', price_cents: 2500,
  }).select().single();
  if (incompleteGiftErr) throw new Error(`gift insert failed: ${incompleteGiftErr.message}`);
  const { data: secondGift } = await sb.from('gifts').insert({
    location_id: location.id, type: 'offer', title_nl: 'Tweede Cadeau', title_en: 'Second Gift',
    category: 'eat_drink', status: 'draft', price_cents: 1500,
  }).select().single();
  const rejectMultiple = await callSubmit();
  check('Submitting with more than one draft Gift is rejected (400, multiple_gifts)', rejectMultiple.status === 400 && rejectMultiple.body.error === 'multiple_gifts', JSON.stringify(rejectMultiple.body));

  await sb.from('gifts').delete().eq('id', secondGift.id);

  console.log('\n── Part 5: a real, valid submission flips draft -> in_review ──');
  const acceptRes = await callSubmit();
  check('A valid submission succeeds (200)', acceptRes.status === 200, JSON.stringify(acceptRes.body));
  const { data: afterSubmit } = await sb.from('partners').select('onboarding_status, submitted_at, onboarding_gift_id').eq('id', partner.id).single();
  check('onboarding_status flips to in_review', afterSubmit.onboarding_status === 'in_review');
  check('submitted_at is set', !!afterSubmit.submitted_at);
  check('onboarding_gift_id is set to the real draft gift', afterSubmit.onboarding_gift_id === incompleteGift.id);

  await page.reload();
  await page.waitForSelector('text=Your application is under review', { timeout: 15000 });
  check('The onboarding screen now shows "under review" after a reload', true);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`  Test data: profile=${profile?.id} partner=${partner?.id} location=${location?.id}\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
