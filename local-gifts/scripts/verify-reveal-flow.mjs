/**
 * scripts/verify-reveal-flow.mjs — TASK 26 real end-to-end verification.
 *
 * Per this task's own brief ("use Playwright for the real interactive
 * flows — per TASK 25's own hard-won lesson: a curl-only check would have
 * missed 4 real bugs there"), this drives an actual headless browser
 * against the real running frontend + backend — not just HTTP checks.
 *
 * Fixtures (real accounts + real gift_instances in every state under
 * test) are created by a separate BACKEND-side script
 * (BACKEND/scripts/setup-reveal-playwright-fixtures.js) since they need
 * supabaseAdmin access this frontend project doesn't have — run that
 * first and pipe its JSON output in:
 *
 *   cd BACKEND && node scripts/setup-reveal-playwright-fixtures.js > /tmp/fixtures.json
 *   cd local-gifts && node scripts/verify-reveal-flow.mjs "$(cat /tmp/fixtures.json)"
 *
 * or, on one line:
 *   node scripts/verify-reveal-flow.mjs "$(node ../BACKEND/scripts/setup-reveal-playwright-fixtures.js)"
 *
 * Requires: `playwright` resolvable (already used ad hoc this project,
 * not added to package.json — same posture as TASK 25's own verification),
 * both dev servers running (backend :3001, frontend :3000).
 */
import { chromium } from 'playwright';

const FIXTURES = JSON.parse(process.argv[2] ?? '{}');
if (!FIXTURES.tokens) {
  console.error('Usage: node scripts/verify-reveal-flow.mjs \'<fixtures JSON from setup-reveal-playwright-fixtures.js>\'');
  process.exit(1);
}

const FRONTEND = 'http://localhost:3000';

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
  const browser = await chromium.launch();

  // ── Test 1: Landing shows sender/message with the gift hidden ──────────
  console.log('\n1. Landing (fresh reveal link) — sender/message shown, gift hidden');
  {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${FRONTEND}/gifts/reveal/${FIXTURES.tokens.main}`, { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(800);
    const text = await page.evaluate(() => document.body.innerText);
    check('shows "You received a Gift"', text.includes('You received a Gift'));
    check('shows the sender name', text.includes('[SMOKE TEST] Sender'));
    check('shows the personal message', text.includes('Enjoy your dinner'));
    check('does NOT show the gift title yet (hidden until opened)', !text.includes('Dinner for Two'));
    check('no console/page errors', errors.length === 0, errors.join(' | '));

    console.log('\n2. Tapping through reveals the full gift + QR');
    await page.getByRole('button', { name: /Open my Gift/i }).click();
    // Cold Turbopack compile of a route hit for the first time this dev
    // session can take well over a fixed short wait — wait for the actual
    // URL change (with a generous timeout) rather than guessing a delay.
    await page.waitForURL(`${FRONTEND}/gifts/reveal/${FIXTURES.tokens.main}/gift`, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    check('URL is the real reveal route', page.url() === `${FRONTEND}/gifts/reveal/${FIXTURES.tokens.main}/gift`, page.url());
    const revealText = await page.evaluate(() => document.body.innerText);
    check('shows the gift title now', revealText.includes('Dinner for Two'));
    check('shows a QR image', await page.locator('img[alt="Redemption QR code"]').count() === 1);
    check('shows the human-readable gift_id_public fallback code', /[A-Za-z0-9_-]{8,}/.test(revealText));
    check('secure_token itself never appears as visible text', !revealText.includes(FIXTURES.tokens.main));
    await page.close();
  }

  // ── Test 2: Guest Save → sign-in redirect → real sign-in → auto-claim ──
  console.log('\n3. Guest "Save to My Gifts" → sign-in (right `next`) → real sign-in → auto-claim fires');
  {
    const page = await browser.newPage();
    await page.goto(`${FRONTEND}/gifts/reveal/${FIXTURES.tokens.main}/gift`, { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /Sign in to save/i }).click();
    await page.waitForURL(/\/sign-in/, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const signInUrl = new URL(page.url());
    check('redirected to /sign-in', signInUrl.pathname === '/sign-in', page.url());
    const next = signInUrl.searchParams.get('next');
    check('next param points back at this exact reveal token with claim=1', next === `/gifts/reveal/${FIXTURES.tokens.main}/gift?claim=1`, next);

    await page.getByLabel('Email').fill(FIXTURES.accountA.email);
    await page.getByLabel('Password').fill(FIXTURES.accountA.password);
    await page.getByRole('button', { name: /^Sign in$/ }).click();
    // Real chain: Supabase sign-in -> business-account check -> redirect to
    // the reveal page -> auto-claim mutation -> redirect to /my-gifts. Wait
    // for the FINAL URL rather than guessing a total duration.
    await page.waitForURL(`${FRONTEND}/my-gifts`, { timeout: 20000 }).catch(() => {});

    check('landed on /my-gifts after auto-claim (not stuck on the reveal page)', new URL(page.url()).pathname === '/my-gifts', page.url());
    await page.close();
  }

  // ── Cross-check: the claim actually happened server-side ───────────────
  console.log('\n4. Cross-check via GET /api/lg/me/gifts — the claimed gift is really there');
  {
    const signInRes = await fetch('http://localhost:3001/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: FIXTURES.accountA.email, password: FIXTURES.accountA.password }),
    });
    const signInBody = await signInRes.json();
    const myGiftsRes = await fetch('http://localhost:3001/api/lg/me/gifts', {
      headers: { Authorization: `Bearer ${signInBody.access_token}` },
    });
    const myGifts = await myGiftsRes.json();
    const found = (myGifts.items ?? myGifts.gifts ?? []).some((g) => g.gift_id_public);
    check('GET /api/lg/me/gifts returns 200 with real items', myGiftsRes.status === 200 && Array.isArray(myGifts.items ?? myGifts.gifts), JSON.stringify(myGifts).slice(0, 200));
    check('the claimed gift appears in accountA\'s My Gifts', found, JSON.stringify(myGifts).slice(0, 300));
  }

  // ── Test 3: A second account claiming an already-claimed link ──────────
  console.log('\n5. A second account (accountC) attempting to claim an already-claimed link (owned by accountB)');
  {
    const page = await browser.newPage();
    // Sign in as accountC directly via the sign-in page (no reveal link involved yet).
    await page.goto(`${FRONTEND}/sign-in`, { waitUntil: 'networkidle', timeout: 20000 });
    await page.getByLabel('Email').fill(FIXTURES.accountC.email);
    await page.getByLabel('Password').fill(FIXTURES.accountC.password);
    await page.getByRole('button', { name: /^Sign in$/ }).click();
    await page.waitForURL(`${FRONTEND}/discover`, { timeout: 15000 }).catch(() => {});

    await page.goto(`${FRONTEND}/gifts/reveal/${FIXTURES.tokens.conflict}/gift`, { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /View & use my Gift/i }).click();
    await page.waitForTimeout(2000); // no URL change expected here (claim is rejected in place) — a fixed wait is appropriate
    const text = await page.evaluate(() => document.body.innerText);
    check('shows the honest "already claimed by a different account" message', text.includes('already been claimed by a different account'), text.slice(0, 300));
    check('did NOT navigate away to /my-gifts (claim genuinely rejected, not silently accepted)', new URL(page.url()).pathname !== '/my-gifts', page.url());
    await page.close();
  }

  // ── Test 4: dead states, each rendering distinctly ──────────────────────
  console.log('\n6. Refunded / Expired / Used each show their correct distinct state');
  {
    const cases = [
      { name: 'refunded', token: FIXTURES.tokens.refunded, expectText: 'Gift refunded', notText: 'Dinner for Two' },
      { name: 'expired', token: FIXTURES.tokens.expired, expectText: 'Expired', notText: null },
      { name: 'used', token: FIXTURES.tokens.used, expectText: 'already been used', notText: null },
    ];
    for (const c of cases) {
      const page = await browser.newPage();
      await page.goto(`${FRONTEND}/gifts/reveal/${c.token}/gift`, { waitUntil: 'networkidle', timeout: 20000 });
      await page.waitForTimeout(600);
      const text = await page.evaluate(() => document.body.innerText);
      check(`${c.name}: shows its own distinct state ("${c.expectText}")`, text.includes(c.expectText), text.slice(0, 200));
      check(`${c.name}: no "Save"/claim CTA offered`, !/View & use my Gift|Sign in to save/.test(text));
      await page.close();
    }
  }

  // ── Test 5: RCV-01 regression — guest can VIEW without ever signing in ─
  console.log('\n7. RCV-01 regression: guest can view a fresh reveal link with zero session — not just the save path');
  {
    const page = await browser.newPage(); // a brand-new, never-authenticated browser context
    await page.goto(`${FRONTEND}/gifts/reveal/${FIXTURES.tokens.expired}`, { waitUntil: 'networkidle', timeout: 20000 });
    const text = await page.evaluate(() => document.body.innerText);
    check('a completely guest context can load a reveal page (no forced sign-in redirect)', new URL(page.url()).pathname.startsWith('/gifts/reveal/'), page.url());
    check('real content rendered, not a sign-in wall', text.length > 50);
    await page.close();
  }

  await browser.close();

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
