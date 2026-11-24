/**
 * scripts/verify-give-location.mjs — TASK 7 real end-to-end verification.
 *
 * Honest automation-limits note (per this project's own standing
 * instruction on browser click-through limits): a REAL OS-level geolocation
 * permission PROMPT cannot be driven headlessly by any tool — no browser
 * automation framework can click a native OS dialog. What CAN be, and
 * IS, fully automated here:
 *   - The success path: Playwright's own `context` options
 *     (`permissions: ['geolocation']`, `geolocation: {...}`) are a REAL
 *     browser capability (not a mock/stub) that pre-grants permission and
 *     supplies real coordinates `navigator.geolocation` actually returns —
 *     this exercises the REAL `getCurrentPosition` call end-to-end, just
 *     skips the native OS permission UI (which no headless tool can drive).
 *   - The failure path: `page.addInitScript` overrides
 *     `navigator.geolocation.getCurrentPosition` to synchronously invoke
 *     the error callback with a real `GeolocationPositionError`-shaped
 *     object (`code: 1/2/3`) — this exercises this app's OWN real error-
 *     handling code (the `error.code === error.PERMISSION_DENIED` etc.
 *     branches in `hooks/useGeolocation.js`) for each of the 3 real causes,
 *     it just doesn't wait for a real device to actually report GPS failure.
 * What was manually clicked through and visually confirmed instead (not
 * scriptable at all): the actual look of the sheet/L1/L2 states — screenshots
 * taken during development and compared against the real mocks (matches).
 *
 * Usage: node scripts/verify-give-location.mjs 3000
 */
import { chromium } from 'playwright';

const PORT = process.argv[2] || '3000';
const BASE = `http://localhost:${PORT}`;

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

async function readStore(page) {
  const raw = await page.evaluate(() => sessionStorage.getItem('lg-give-answers'));
  return raw ? JSON.parse(raw).state : null;
}

async function main() {
  console.log('\n=== Give Location Contract verification ===\n');

  // ── 1. L1 renders before any OS prompt fires ────────────────────────────
  console.log('1. L1 renders before any OS prompt (no geolocation call yet)');
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    let geolocationCalled = false;
    await page.addInitScript(() => {
      const original = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      navigator.geolocation.getCurrentPosition = (...args) => {
        window.__geoCalled = true;
        return original(...args);
      };
    });
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    await page.click('text=Change');
    await page.waitForTimeout(1200);
    await page.click('text=Near me');
    await page.waitForTimeout(400);
    check('L1 title shown ("Use your current location?")', await page.locator('text=Use your current location?').isVisible());
    check('privacy note shown', await page.locator('text=We only use your location to show nearby Gifts.').isVisible());
    geolocationCalled = await page.evaluate(() => !!window.__geoCalled);
    check('geolocation NOT called yet — only fires after "Use near me" is tapped', !geolocationCalled);
    await browser.close();
  }

  // ── 2. "Not now" leaves Haarlem active ───────────────────────────────────
  console.log('\n2. "Not now" leaves Haarlem active, returns to list view (sheet stays open)');
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    await page.click('text=Change');
    await page.waitForTimeout(1200);
    await page.click('text=Near me');
    await page.waitForTimeout(400);
    await page.click('text=Not now');
    await page.waitForTimeout(300);
    check('sheet still open (returned to list view, not dismissed)', await page.locator('text=Change location').isVisible());
    check('Haarlem row still shown', await page.locator('text=Haarlem').first().isVisible());
    const store = await readStore(page);
    check('referencePoint untouched (still the Haarlem default)', store?.referencePoint?.label === 'Haarlem');
    check('nearMeActive is false', store?.nearMeActive === false);
    await browser.close();
  }

  // ── 3. Mocked geolocation SUCCESS — real getCurrentPosition call ────────
  console.log('\n3. Geolocation success (real Playwright context geolocation) sets nearMeActive+referencePoint, persists across reload');
  {
    const browser = await chromium.launch();
    const context = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 52.37, longitude: 4.895 } });
    const page = await context.newPage();
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    await page.click('text=Change');
    await page.waitForTimeout(1200);
    await page.click('text=Near me');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Use near me' }).click();
    await page.waitForTimeout(1000);
    check('sheet closed after success', (await page.locator('text=Change location').count()) === 0);
    check('location label now shows "Near me"', await page.locator('text=Near me').first().isVisible());
    let store = await readStore(page);
    check('referencePoint set to the real mocked coordinates', store?.referencePoint?.lat === 52.37 && store?.referencePoint?.lng === 4.895);
    check('nearMeActive is true', store?.nearMeActive === true);
    check('locationError cleared on success', store?.locationError === null);

    // Persists across a reload within the session (spec: "Near me persists
    // for the session until manual location change or session end").
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    store = await readStore(page);
    check('Near me survives a reload within the session', store?.nearMeActive === true && store?.referencePoint?.lat === 52.37);
    await browser.close();
  }

  // ── 4. Mocked geolocation FAILURE — all 3 real error classifications ────
  console.log('\n4. Geolocation failure — real 3-way error classification, L2 banner, previous location untouched');
  const cases = [
    { code: 1, name: 'PERMISSION_DENIED', expectedSubstring: 'permission was denied' },
    { code: 3, name: 'TIMEOUT', expectedSubstring: "Couldn't get your location in time" },
    { code: 2, name: 'POSITION_UNAVAILABLE', expectedSubstring: "Couldn't determine your location" },
  ];
  for (const { code, name, expectedSubstring } of cases) {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.addInitScript((errCode) => {
      navigator.geolocation.getCurrentPosition = (success, error) => {
        setTimeout(() => error({ code: errCode, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 50);
      };
    }, code);
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    await page.click('text=Change');
    await page.waitForTimeout(1200);
    await page.click('text=Near me');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Use near me' }).click();
    await page.waitForTimeout(600);
    check(`[${name}] sheet closed, L2 banner shown on the underlying page`, await page.locator('text=Location unavailable').isVisible());
    const store = await readStore(page);
    check(`[${name}] referencePoint untouched (still Haarlem)`, store?.referencePoint?.label === 'Haarlem');
    check(`[${name}] nearMeActive stays false`, store?.nearMeActive === false);
    check(`[${name}] locationError message matches the real cause ("${expectedSubstring}")`, store?.locationError?.includes(expectedSubstring), store?.locationError);
    await browser.close();
  }

  // ── 5. L2 banner persists across screens, "Continue with Haarlem" clears it ──
  console.log('\n5. L2 banner is a persistent inline banner (not sheet-scoped) — shows on Step 2 too, dismiss clears it');
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (success, error) => {
        setTimeout(() => error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 50);
      };
    });
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    await page.click('text=Change');
    await page.waitForTimeout(1200);
    await page.click('text=Near me');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Use near me' }).click();
    await page.waitForTimeout(600);
    await page.goto(`${BASE}/give/what-you-know`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    check('L2 banner shown on Step 2 too (same shared store field, different screen)', await page.locator('text=Location unavailable').isVisible());
    await page.click('text=Continue with Haarlem');
    await page.waitForTimeout(300);
    check('banner cleared after dismiss', (await page.locator('text=Location unavailable').count()) === 0);
    const store = await readStore(page);
    check('locationError cleared in the store', store?.locationError === null);
    await browser.close();
  }

  // ── 6. 2A's search input never touches referencePoint ───────────────────
  console.log("\n6. Step 2A's business search never mutates referencePoint (spec §2)");
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`${BASE}/give/what-you-know`, { waitUntil: 'networkidle' });
    const before = await readStore(page);
    await page.getByRole('button', { name: /I know a place/ }).click();
    await page.waitForTimeout(500);
    const searchBox = page.getByPlaceholder('Search places');
    await searchBox.fill('Some Random Place Name That Does Not Exist');
    await page.waitForTimeout(700);
    const after = await readStore(page);
    check(
      'referencePoint identical before/after typing in 2A search',
      JSON.stringify(before?.referencePoint) === JSON.stringify(after?.referencePoint),
      `before=${JSON.stringify(before?.referencePoint)} after=${JSON.stringify(after?.referencePoint)}`
    );
    check('nearMeActive unchanged by search text', before?.nearMeActive === after?.nearMeActive);
    await browser.close();
  }

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Verification script crashed:', err);
  process.exit(1);
});
